export default {
  fetch(request, env) {
    // The existing relay enforces Netlify Origin, room, token and owner checks.
    const path=new URL(request.url).pathname
    if (/^\/link\/[a-f0-9]{32}$/.test(path) && ['OPTIONS','POST'].includes(request.method)
        && request.headers.get('Origin')==='https://simon-kk-ui.github.io')
      return env.RELAY.fetch(request)
    if (!/^\/ws\/[a-f0-9]{32}\/(host|control|video|upload)$/.test(new URL(request.url).pathname))
      return new Response(null, { status: 404 })
    return env.RELAY.fetch(request)
  }
}
