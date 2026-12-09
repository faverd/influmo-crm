import { NextRequest, NextResponse } from 'next/server'
import { randomUUID, timingSafeEqual } from 'crypto'
import { createServiceClient } from '@/lib/supabase/server'
import { generateCotizacionPDF, type CompanyBranding, type CotizacionPdfData } from '@/lib/cotizacion-pdf'

// Servidor MCP (Streamable HTTP, sin estado) para agentes externos (Rerun, etc.).
// Auth: header `Authorization: Bearer <MCP_API_KEY>`. Sin tool de borrado a propósito.
export const runtime = 'nodejs'
export const maxDuration = 60

const COT_COLS = [
  'cliente_nombre', 'cliente_email', 'cliente_telefono', 'cliente_ruc', 'cliente_direccion',
  'vendedor', 'contacto', 'cond_pago', 'validez', 'tiempo_entrega', 'lugar_entrega', 'garantia',
  'ref_ubicacion', 'moneda', 'estado', 'notas', 'fecha_emision', 'fecha_vencimiento',
]

const FAC_COLS = [
  'cotizacion_id', 'cliente_nombre', 'cliente_email', 'cliente_ruc', 'estado', 'moneda', 'notas',
  'fecha_emision', 'fecha_vencimiento', 'fecha_pago',
]

// Lista blanca de tablas/campos que el agente puede leer y escribir.
const TABLAS: Record<string, { table: string; search: string[]; cols: string[]; required: string }> = {
  contactos: {
    table: 'registro_contactos', search: ['nombre_completo', 'email', 'telefono', 'empresa_nombre'], required: 'nombre_completo',
    cols: ['nombre_completo', 'documento', 'tipo_documento', 'fecha_nacimiento', 'genero', 'cargo', 'empresa_id', 'empresa_nombre',
      'profesion', 'email', 'telefono', 'whatsapp', 'linkedin', 'sitio_web', 'pais', 'departamento', 'provincia', 'distrito',
      'direccion', 'estado', 'intereses'],
  },
  empresas: {
    table: 'registro_empresas', search: ['razon_social', 'nombre_comercial', 'ruc'], required: 'razon_social',
    cols: ['razon_social', 'nombre_comercial', 'ruc', 'tipo_empresa', 'sector_productivo', 'estado', 'pais', 'departamento',
      'provincia', 'distrito', 'direccion', 'contacto_nombre', 'contacto_cargo', 'contacto_telefono', 'contacto_whatsapp',
      'contacto_email', 'categoria_cliente', 'moneda'],
  },
  proyectos: {
    table: 'proyectos', search: ['nombre', 'cliente_nombre'], required: 'nombre',
    cols: ['nombre', 'descripcion', 'cliente_nombre', 'estado', 'tipo', 'direccion', 'presupuesto', 'moneda', 'fecha_inicio',
      'fecha_fin', 'progreso', 'notas', 'cotizacion_id'],
  },
  cotizaciones: { table: 'cotizaciones', search: ['numero', 'cliente_nombre', 'cliente_email'], cols: COT_COLS, required: 'cliente_nombre' },
  facturas: { table: 'facturas', search: ['numero', 'cliente_nombre', 'cliente_email', 'cliente_ruc'], cols: FAC_COLS, required: 'cliente_nombre' },
  gastos: {
    table: 'gastos', search: ['descripcion', 'proveedor', 'categoria'], required: 'descripcion',
    cols: ['descripcion', 'categoria', 'monto', 'moneda', 'proveedor', 'proyecto_id', 'fecha', 'comprobante_url', 'notas'],
  },
}
const TABLA_ENUM = Object.keys(TABLAS)

const itemSchema = {
  type: 'object',
  properties: {
    descripcion: { type: 'string' }, cantidad: { type: 'number' },
    precio_unitario: { type: 'number', description: 'Precio unitario SIN IGV' },
    unidad: { type: 'string', description: 'm², und, glb, ml…' },
  },
  required: ['descripcion', 'cantidad', 'precio_unitario'],
}
const cotProps = Object.fromEntries(COT_COLS.map(c => [c, { type: 'string' }]))
const facProps = Object.fromEntries(FAC_COLS.map(c => [c, { type: 'string' }]))

const TOOLS = [
  {
    name: 'buscar',
    description: 'Busca/lista registros del CRM. tabla: contactos (clientes), empresas, proyectos, cotizaciones, facturas o gastos. Sin "q" devuelve los más recientes.',
    inputSchema: {
      type: 'object',
      properties: {
        tabla: { type: 'string', enum: TABLA_ENUM }, q: { type: 'string', description: 'Texto a buscar (nombre, email, RUC, número de cotización…)' },
        limite: { type: 'number', description: 'Máx. resultados (1-100, por defecto 20)' },
      },
      required: ['tabla'],
    },
  },
  {
    name: 'guardar_registro',
    description: 'Crea un contacto/cliente, empresa, proyecto o gasto (sin id) o lo actualiza (con id). Cotizaciones y facturas tienen sus propias herramientas.',
    inputSchema: {
      type: 'object',
      properties: {
        tabla: { type: 'string', enum: ['contactos', 'empresas', 'proyectos', 'gastos'] }, id: { type: 'string', description: 'UUID; solo para actualizar' },
        datos: { type: 'object', description: 'Campos a guardar. contactos: nombre_completo*, email, telefono, whatsapp, cargo, empresa_nombre… empresas: razon_social*, ruc, direccion, contacto_*… proyectos: nombre*, cliente_nombre*, estado, presupuesto, fecha_inicio… gastos: descripcion*, monto*, categoria (materiales, mano de obra, transporte, herramientas, marketing, oficina, servicios, otros), moneda, proveedor, fecha, notas' },
      },
      required: ['tabla', 'datos'],
    },
  },
  {
    name: 'crear_cotizacion',
    description: 'Crea una cotización (IGV 18% y total se calculan solos; el número COT-#### se asigna solo). Devuelve la cotización; usa generar_pdf_cotizacion para el PDF.',
    inputSchema: {
      type: 'object',
      properties: { ...cotProps, items: { type: 'array', items: itemSchema }, moneda: { type: 'string', enum: ['PEN', 'USD'] } },
      required: ['cliente_nombre', 'items'],
    },
  },
  {
    name: 'actualizar_cotizacion',
    description: 'Actualiza una cotización por id (estado: borrador, enviada, aprobada, rechazada, vencida). Si envías items se recalculan los totales.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, ...cotProps, items: { type: 'array', items: itemSchema } },
      required: ['id'],
    },
  },
  {
    name: 'crear_factura',
    description: 'Crea una factura (FAC-####, estado pendiente; IGV 18% y total se calculan solos). Puedes enlazarla con cotizacion_id.',
    inputSchema: {
      type: 'object',
      properties: { ...facProps, items: { type: 'array', items: itemSchema }, moneda: { type: 'string', enum: ['PEN', 'USD'] } },
      required: ['cliente_nombre', 'items'],
    },
  },
  {
    name: 'actualizar_factura',
    description: 'Actualiza una factura por id (estado: pendiente, pagada, vencida, anulada; al marcar pagada se pone fecha_pago de hoy si no la envías). Si envías items se recalculan los totales.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' }, ...facProps, items: { type: 'array', items: itemSchema } },
      required: ['id'],
    },
  },
  {
    name: 'generar_pdf_cotizacion',
    description: 'Genera el PDF de una cotización (por id o número COT-####) y devuelve un enlace de descarga.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'UUID o número COT-####' } }, required: ['id'] },
  },
]

type Item = { descripcion: string; cantidad: number; precio_unitario: number; unidad?: string }
type Args = Record<string, unknown>

const clean = (s: string) => s.replace(/[,()%*\\]/g, ' ').trim()
const pick = (src: Args, cols: string[]) => {
  const out: Record<string, unknown> = {}
  for (const c of cols) if (c in src) out[c] = src[c] === '' ? null : src[c]
  return out
}

function totals(items: Item[]) {
  const subtotal = parseFloat(items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0).toFixed(2))
  const igv = parseFloat((subtotal * 0.18).toFixed(2))
  return { subtotal, igv, total: parseFloat((subtotal + igv).toFixed(2)) }
}

function validItems(v: unknown): Item[] {
  if (!Array.isArray(v) || !v.length) throw new Error('items debe ser una lista con al menos un ítem')
  return v.map((i, n) => {
    const it = i as Item
    if (!it?.descripcion || !(Number(it.cantidad) > 0) || !(Number(it.precio_unitario) >= 0)) {
      throw new Error(`Ítem ${n + 1} inválido: requiere descripcion, cantidad > 0 y precio_unitario >= 0`)
    }
    return { descripcion: String(it.descripcion), cantidad: Number(it.cantidad), precio_unitario: Number(it.precio_unitario), unidad: it.unidad ?? 'und' }
  })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function runTool(name: string, a: Args): Promise<unknown> {
  const db = createServiceClient()

  if (name === 'buscar') {
    const t = TABLAS[String(a.tabla)]
    if (!t) throw new Error(`tabla debe ser una de: ${TABLA_ENUM.join(', ')}`)
    const limit = Math.min(Math.max(Number(a.limite) || 20, 1), 100)
    let q = db.from(t.table).select('*').order('created_at', { ascending: false }).limit(limit)
    const text = clean(String(a.q ?? ''))
    if (text) q = q.or(t.search.map(c => `${c}.ilike.%${text}%`).join(','))
    const { data, error } = await q
    if (error) throw new Error(error.message)
    return data
  }

  if (name === 'guardar_registro') {
    const t = TABLAS[String(a.tabla)]
    if (!t || !['contactos', 'empresas', 'proyectos', 'gastos'].includes(String(a.tabla))) {
      throw new Error('tabla debe ser contactos, empresas, proyectos o gastos')
    }
    const payload = pick((a.datos ?? {}) as Args, t.cols)
    if ('monto' in payload && !(Number(payload.monto) >= 0)) throw new Error('datos.monto debe ser un número >= 0')
    if (a.id) {
      if (!UUID.test(String(a.id))) throw new Error('id inválido')
      const { data, error } = await db.from(t.table).update(payload).eq('id', a.id).select().single()
      if (error) throw new Error(error.message)
      return data
    }
    if (!String(payload[t.required] ?? '').trim()) throw new Error(`datos.${t.required} es obligatorio`)
    if (a.tabla === 'proyectos' && !payload.cliente_nombre) throw new Error('datos.cliente_nombre es obligatorio')
    if (a.tabla === 'gastos' && !(Number(payload.monto) >= 0)) throw new Error('datos.monto es obligatorio')
    const { data, error } = await db.from(t.table).insert(payload).select().single()
    if (error) throw new Error(error.message)
    return data
  }

  if (name === 'crear_cotizacion') {
    const items = validItems(a.items)
    if (!String(a.cliente_nombre ?? '').trim()) throw new Error('cliente_nombre es obligatorio')
    const { count } = await db.from('cotizaciones').select('*', { count: 'exact', head: true })
    const numero = `COT-${String((count ?? 0) + 1).padStart(4, '0')}`
    const row = {
      estado: 'borrador', moneda: 'PEN', fecha_emision: new Date().toISOString().slice(0, 10),
      ...pick(a, COT_COLS), numero, items, ...totals(items),
    }
    const { data, error } = await db.from('cotizaciones').insert(row).select().single()
    if (error) throw new Error(error.message)
    return data
  }

  if (name === 'actualizar_cotizacion') {
    if (!UUID.test(String(a.id))) throw new Error('id inválido')
    const patch: Record<string, unknown> = pick(a, COT_COLS)
    if ('items' in a) { const items = validItems(a.items); Object.assign(patch, { items }, totals(items)) }
    const { data, error } = await db.from('cotizaciones').update(patch).eq('id', a.id).select().single()
    if (error) throw new Error(error.message)
    return data
  }

  if (name === 'crear_factura') {
    const items = validItems(a.items)
    if (!String(a.cliente_nombre ?? '').trim()) throw new Error('cliente_nombre es obligatorio')
    const { count } = await db.from('facturas').select('*', { count: 'exact', head: true })
    const numero = `FAC-${String((count ?? 0) + 1).padStart(4, '0')}`
    const row = { estado: 'pendiente', moneda: 'PEN', ...pick(a, FAC_COLS), numero, items, ...totals(items) }
    const { data, error } = await db.from('facturas').insert(row).select().single()
    if (error) throw new Error(error.message)
    return data
  }

  if (name === 'actualizar_factura') {
    if (!UUID.test(String(a.id))) throw new Error('id inválido')
    const patch: Record<string, unknown> = { ...pick(a, FAC_COLS), updated_at: new Date().toISOString() }
    if (a.estado === 'pagada' && !patch.fecha_pago) patch.fecha_pago = new Date().toISOString().slice(0, 10)
    if ('items' in a) { const items = validItems(a.items); Object.assign(patch, { items }, totals(items)) }
    const { data, error } = await db.from('facturas').update(patch).eq('id', a.id).select().single()
    if (error) throw new Error(error.message)
    return data
  }

  if (name === 'generar_pdf_cotizacion') {
    const key = String(a.id ?? '')
    const { data: cot, error } = await db.from('cotizaciones').select('*').eq(UUID.test(key) ? 'id' : 'numero', key).maybeSingle()
    if (error) throw new Error(error.message)
    if (!cot) throw new Error('Cotización no encontrada')

    const { data: st } = await db.from('settings').select('key, value').like('key', 'cot_%')
    const { data: br } = await db.from('settings').select('key, value').in('key', ['brand_button_color', 'brand_accent_color'])
    const get = (k: string) => [...(st ?? []), ...(br ?? [])].find(s => s.key === k)?.value as string | undefined
    const company: CompanyBranding = {
      logoUrl: get('cot_logo') || undefined, empresa: get('cot_empresa') || 'Mi Empresa', ruc: get('cot_ruc') || '',
      telefono: get('cot_tel') || '', email: get('cot_email') || '', direccion: get('cot_direccion') || '', web: get('cot_web') || '',
      terminos: get('cot_terminos') || 'Precios incluyen IGV. Cotización válida según los días indicados.',
      footerHtml: get('cot_footer_html') || '', accent: get('brand_button_color') || get('brand_accent_color') || '#0d9488',
    }
    // shortcut: en servidor el logo se omite (loadImage usa FileReader/Image del navegador); se imprime el nombre de empresa.
    const doc = await generateCotizacionPDF({ ...cot, items: cot.items ?? [] } as CotizacionPdfData, company)
    const path = `cotizaciones/${cot.numero}-${randomUUID()}.pdf`
    const { error: upErr } = await db.storage.from('bot-documents').upload(path, Buffer.from(doc.output('arraybuffer')), { contentType: 'application/pdf' })
    if (upErr) throw new Error(upErr.message)
    return { numero: cot.numero, total: cot.total, moneda: cot.moneda, pdf_url: db.storage.from('bot-documents').getPublicUrl(path).data.publicUrl }
  }

  throw new Error(`Herramienta desconocida: ${name}`)
}

function authorized(req: NextRequest) {
  const key = process.env.MCP_API_KEY
  if (!key) return false
  const got = Buffer.from((req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''))
  const want = Buffer.from(key)
  return got.length === want.length && timingSafeEqual(got, want)
}

async function handle(msg: { id?: unknown; method?: string; params?: Record<string, unknown> }) {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id, result })
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id, error: { code, message } })
  if (msg.id === undefined) return null // notificación: sin respuesta

  switch (msg.method) {
    case 'initialize':
      return ok({
        protocolVersion: (msg.params?.protocolVersion as string) || '2025-03-26',
        capabilities: { tools: {} }, serverInfo: { name: 'influmo-crm', version: '1.0.0' },
      })
    case 'ping': return ok({})
    case 'tools/list': return ok({ tools: TOOLS })
    case 'tools/call':
      try {
        const out = await runTool(String(msg.params?.name), (msg.params?.arguments ?? {}) as Args)
        return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] })
      } catch (e) {
        return ok({ isError: true, content: [{ type: 'text', text: e instanceof Error ? e.message : 'Error' }] })
      }
    default: return fail(-32601, `Método no soportado: ${msg.method}`)
  }
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } })
  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }, { status: 400 })
  const out = Array.isArray(body) ? (await Promise.all(body.map(handle))).filter(Boolean) : await handle(body)
  return out === null || (Array.isArray(out) && !out.length) ? new NextResponse(null, { status: 202 }) : NextResponse.json(out)
}

export async function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: 'POST' } })
}
