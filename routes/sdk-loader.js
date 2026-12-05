// Share the pending SDK request across map instances. The provider callback can
// precede publication of its Map constructor, so wait for the actual API.
export function sdkLoader(provider, getApi, scriptUrl) {
  let pending, sequence = 0, denied = false;
  const authEvent = 'musubu:map-auth-error';
  window.addEventListener(authEvent, event => {
    if (event.detail?.provider === provider) denied = true;
  });
  return function load(key) {
    if (denied) return Promise.reject(Error(provider + ' authorization failed'));
    if (getApi()?.Map) return Promise.resolve(getApi());
    if (!pending) pending = (async () => {
      const callback = 'musubuSdk_' + provider + '_' + (++sequence);
      const url = await scriptUrl(key, callback);
      return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        function finish(error) {
          clearTimeout(timeout);
          clearInterval(poll);
          window.removeEventListener(authEvent, auth);
          delete window[callback];
          script.onerror = null;
          if (error) { script.remove(); reject(error); }
          else resolve(getApi());
        }
        function check() { if (getApi()?.Map) finish(); }
        function auth(event) {
          if (event.detail?.provider === provider) finish(Error(provider + ' authorization failed'));
        }
        const poll = setInterval(check, 80);
        const timeout = setTimeout(() => finish(Error(provider + ' SDK timeout')), 30000);
        window.addEventListener(authEvent, auth);
        window[callback] = check;
        script.async = true;
        script.referrerPolicy = 'strict-origin-when-cross-origin';
        script.onerror = () => finish(Error(provider + ' SDK network error'));
        script.src = url;
        document.head.append(script);
      });
    })().finally(() => { pending = null; });
    return pending;
  };
}
