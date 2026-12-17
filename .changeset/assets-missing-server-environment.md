---
"@pitlane/assets": patch
---

A build without the server environment `assets()` needs now stops with an error that says so, names the missing environment, and shows how to add an `ssr` environment with a server entry or name another one in `assets({ serverEnvironments })`. It used to fail with `[assets] Unknown server environment: ssr`, after building any server environments that did exist. The README's setup now shows the server environment a standalone Vite app has to configure.
