import { readFileSync } from 'node:fs';
import { mathjax } from '@mathjax/src/js/mathjax.js';
import { MathML } from '@mathjax/src/js/input/mathml.js';
import { CHTML } from '@mathjax/src/js/output/chtml.js';
import { liteAdaptor } from '@mathjax/src/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from '@mathjax/src/js/handlers/html.js';
import { AssistiveMmlHandler } from '@mathjax/src/js/a11y/assistive-mml.js';
import '@mathjax/src/js/util/asyncLoad/esm.js';
import { MathJaxPagellaFont } from '@mathjax/mathjax-pagella-font/js/chtml.js';
import { parse } from 'node-html-parser';

// Translate the layout conventions encoded by Typst's HTML exporter.
function standardize(math) {
  for (const code of math.querySelectorAll('code')) {
    const text = code.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    code.replaceWith(`<mtext mathvariant="monospace">${text}</mtext>`);
  }
  for (const mo of math.querySelectorAll('mo[form="prefix"]')) {
    if (!/^\p{L}[\p{L}\p{N}]*$/u.test(mo.text)) continue;
    const variant = mo.text.length === 1 ? ' mathvariant="normal"' : '';
    mo.replaceWith(`<mi${variant}>${mo.text}</mi>`);
  }
  for (const mo of math.querySelectorAll('mover > mo')) {
    if (mo.text !== '\u0305') continue;
    mo.set_content('‾');
    mo.setAttribute('stretchy', 'true');
  }
  for (const table of math.querySelectorAll('mtable')) {
    if (table.classList.contains('aligned')) {
      const rows = table.querySelectorAll('mtr').map(row => row.querySelectorAll(':scope > mtd'));
      const columns = Math.max(0, ...rows.map(row => row.length));
      table.setAttribute('columnalign', Array.from({ length: columns }, (_, i) => i % 2 ? 'left' : 'right').join(' '));
      table.setAttribute('columnspacing', '0em');
      for (const row of rows) {
        row.forEach((cell, i) => {
          if (i % 2 && cell.firstElementChild?.rawTagName === 'mo') {
            cell.insertAdjacentHTML('afterbegin', '<mi></mi>');
          }
        });
      }
    }
    if (table.classList.contains('cases')) {
      table.setAttribute('columnalign', 'left');
      table.setAttribute('columnspacing', '1em');
    } else if (table.classList.contains('left-align')) {
      table.setAttribute('columnalign', 'left');
    } else if (table.classList.contains('right-align')) {
      table.setAttribute('columnalign', 'right');
    }
    if (table.classList.contains('multiline-equation')) {
      table.setAttribute('displaystyle', 'true');
      table.setAttribute('rowspacing', '0.5em');
    }
  }
  return math.toString();
}

async function typeset(html) {
  const formulas = parse(html).querySelectorAll('math');
  if (!formulas.length) return html;

  const fontRoot = new URL('.', import.meta.resolve('@mathjax/mathjax-pagella-font/package.json'));
  MathJaxPagellaFont.OPTIONS.dynamicPrefix = new URL('mjs/chtml/dynamic', fontRoot).href;
  const adaptor = liteAdaptor();
  AssistiveMmlHandler(RegisterHTMLHandler(adaptor));
  const output = new CHTML({
    fontData: MathJaxPagellaFont,
    fontURL: '__PAGELLA_FONTS__',
    displayOverflow: 'scroll',
    matchFontHeight: false,
  });
  const fail = (_doc, _math, error) => { throw error; };
  const slots = formulas.map(math => `<mjx-slot>${standardize(math)}</mjx-slot>`);
  const doc = mathjax.document(`<body>${slots.join('')}</body>`, {
    InputJax: new MathML(),
    OutputJax: output,
    compileError: fail,
    typesetError: fail,
  });
  await doc.renderPromise();

  // Replace only the original MathML ranges, including formulas inside templates.
  const rendered = adaptor.tags(adaptor.body(doc.document), 'mjx-slot');
  let cursor = 0;
  const parts = formulas.map(({ range: [start, end] }, i) => {
    const part = html.slice(cursor, start) + adaptor.innerHTML(rendered[i]);
    cursor = end;
    return part;
  });
  parts.push(html.slice(cursor));

  const css = adaptor.textContent(output.chtmlStyles).replace(
    /__PAGELLA_FONTS__\/([\w.-]+\.woff2)/g,
    (_, file) => {
      const font = readFileSync(new URL(`chtml/woff2/${file}`, fontRoot));
      return `data:font/woff2;base64,${font.toString('base64')}`;
    },
  );
  return parts.join('').replace('</head>', () => `<style data-zk-math>${css}</style></head>`);
}

process.stdout.write(await typeset(readFileSync(0, 'utf8')));
