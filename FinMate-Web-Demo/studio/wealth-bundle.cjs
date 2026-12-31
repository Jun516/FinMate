// Bundle the app's exact import/export, deduplication, cost and performance
// calculations. Only the environment adapters differ in the standalone site.
const fs = require('node:fs');
const path = require('node:path');
const web = path.resolve(__dirname, '../../Folio-Personal/opendot/web');
const ts = require(path.join(web, 'node_modules/typescript'));
function moduleSource(name) {
  const filename = path.join(web, 'src/finmate', name + '.ts');
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: false,
      removeComments: true,
    },
  });
  return `((require, exports) => {
    ${outputText}
  })(load, modules["./${name}"] = {});`;
}

const core = `(() => {
  const short = s => s.replace(/\\.US$/, "");
  const company = s => holdings.find(h => h[0] === short(s))?.[1] || short(s);
  const modules = {
    papaparse: { default: Papa },
    "./client": { short, company },
    "./demoMarket": {
      demoPositions: names.map(i => ({
        symbol: holdings[i][0] + ".US",
        weight: holdings[i][3],
        close: close0[i],
      })),
      demoMarket: symbol => ({
        bars: prices[holdings.findIndex(h => h[0] === short(symbol))]
          .slice(lastDay - 261, lastDay + 1)
          .map(b => ({ t: Date.parse(b.date), c: b.c })),
      }),
    },
  };
  const load = id => modules[id];
  ${moduleSource('trade-csv')}
  ${moduleSource('wealth')}
  return { ...modules["./trade-csv"], ...modules["./wealth"] };
})()`;

module.exports = fs.readFileSync(path.join(__dirname, 'wealth.js'), 'utf8')
  .replace('__FINMATE_WEALTH_CORE__', () => core);
