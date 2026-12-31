// Public CORS adapter for the employee-authenticated HD Studio endpoint.
// HD validates the bearer with Auth and applies its own MFA, roles and revision checks.
const operations = new Set(['context', 'studio.library.get', 'studio.documents.list',
  'studio.documents.get', 'studio.documents.save', 'studio.documents.create'])
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store', 'Content-Type': 'application/json',
}
const error = (status: number, code: string) => Response.json({ok:false,error:code},{status,headers})
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, {status:204,headers})
  if (req.method !== 'POST') return error(405,'method')
  const auth = req.headers.get('authorization') || ''
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return error(401,'sign_in')
  const max = 3000000
  if (!req.body || Number(req.headers.get('content-length')) > max) return error(413,'size')
  let input
  try {
    let n = 0
    const stream = req.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        if ((n += chunk.length) > max) throw Error('size')
        controller.enqueue(chunk)
      }
    }))
    input = await new Response(stream).json()
  } catch {return error(400,'invalid_request')}
  if (!operations.has(input?.op)) return error(400,'invalid_operation')
  try {
    const result = await fetch(Deno.env.get('SUPABASE_URL')+'/functions/v1/hd-api', {
      method:'POST', redirect:'error', signal:AbortSignal.timeout(45000),
      headers:{authorization:auth,apikey:Deno.env.get('SUPABASE_ANON_KEY')!, 'content-type':'application/json'},
      body:JSON.stringify({op:input.op,args:input.args || {}})
    })
    return new Response(result.body,{status:result.status,headers})
  } catch {return error(502,'network')}
})
