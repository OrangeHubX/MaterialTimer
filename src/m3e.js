// The @m3e/web components the app uses (M3 Expressive web components, built on Lit).
//
// Picture-in-picture: Lit normally gives each shadow root its styles as constructed
// stylesheets (adoptedStyleSheets). Those belong to the document that made them, so a
// component moved into the Document Picture-in-Picture window would lose every style.
// shady.js, imported before this module, sets `window.ShadyCSS = { nativeShadow: false }`;
// Lit's feature check (reactive-element's `supportsAdoptingStyleSheets`) then writes a
// <style> element into each shadow root instead, and the styles travel with the element.
// This relies on Lit's internals: check picture-in-picture after any Lit or @m3e/web upgrade.
import '@m3e/web/button';
import '@m3e/web/icon-button';
import '@m3e/web/button-group';
import '@m3e/web/dialog';
import '@m3e/web/bottom-sheet';
import '@m3e/web/slider';
import '@m3e/web/switch';
import '@m3e/web/chips';
import '@m3e/web/snackbar';
import '@m3e/web/nav-bar';
import '@m3e/web/nav-rail';
import '@m3e/web/progress-indicator';
import '@m3e/web/loading-indicator';
import '@m3e/web/form-field';
import '@m3e/web/tabs';
import '@m3e/web/menu';
import '@m3e/web/divider';
