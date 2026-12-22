/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;
/** true only in the Windows app (vite build --mode desktop) */
declare const __DESKTOP__: boolean;
/** true only in the iPhone app (vite build --mode ios) */
declare const __IOS__: boolean;
/** either of the two */
declare const __APP__: boolean;
