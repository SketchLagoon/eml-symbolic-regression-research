/**
 * `plotly.js-dist-min` ships pre-bundled JS but no .d.ts. Re-export
 * `plotly.js`'s typings so consumers (FormulaSurface3D) get IntelliSense
 * and type safety on `Plotly.newPlot`, `Plotly.purge`, layout shapes, etc.
 */
declare module "plotly.js-dist-min" {
  import * as Plotly from "plotly.js";
  export = Plotly;
}
