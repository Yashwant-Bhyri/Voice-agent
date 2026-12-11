export default {
  fetch(request,env) {
    const url=new URL(request.url);
    if(!url.pathname.startsWith('/rt/'))return env.ASSETS.fetch(request);
    if(url.hostname!=='fair-voice-bridge.pages.dev')return new Response('Production only',{status:403});
    return env.INTERPRETER.fetch(request);
  }
};
