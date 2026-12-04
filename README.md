
## Department of Ornithology

This repository holds the source for the public website of the Department of Ornithology in Seewiesen, accessible at [ornithology.bi.mpg.de](http://ornithology.bi.mpg.de) . 

### Credits

This project uses the following software:

* **quarto**: [quarto ](https://quarto.org/) for dynamic document creation.
* **quarto extension**: [quarto fontawesome](https://github.com/quarto-ext/fontawesome) for using fa in quarto.
* **globe.gl**: [globe.gl ](https://globe.gl/) for interactive 3D globes.
* **three.js**: [three.js ](https://threejs.org/) for the homepage's 3D flock (and under globe.gl).
* **marked**: [marked ](https://marked.js.org/) for markdown parsing.
* **bootbox**: [bootbox ](https://bootboxjs.com/) for modal windows and dialogs.
* **d3js**: [d3js ](https://d3js.org) for csv parsing and data visualization.
* **esbuild**: [esbuild ](https://esbuild.github.io/) for bundling the homepage scripts.


### How to contribute

#### Images
 * Images should be `*.webp` files and no larger than 2000px in width.

#### Text
 * Text is contained in  `*.qmd` files and written in markdown. See for example [quarto.org](https://quarto.org/docs/authoring/markdown-basics.html) or [markdownguide.org](https://www.markdownguide.org/cheat-sheet/) for more info.
  

#### Adding a new publication in `/CONTENT/data/publications.bib`
 * check https://www.bibtex.com/g/bibtex-format/ for more info.
 * search and use Google Scholar to export to bib.
 * add new publications on top. 
 * when the entry is an editorial add `group  = {editorial}` to the bib entry.
 * always write `year` as `year = {YYYY}`
 * always add a space after title, author, etc. 
 * if the pdf is made available :
    - add the pdf file to `/CONTENT/biblio/pdfs`
    - add `pdf = {fileName.pdf}`. For `fileName` see _Naming conventions_.
 * check any entry with e.g. [bibtex-tidy](https://flamingtempura.github.io/bibtex-tidy/)

#### Adding a __news__ item in `/CONTENT/news/YYYY/`
  * Create a new `.*qmd` file using a previous file as template. 
  
#### Naming conventions
  * as naming template, use `AuthorKeywordYear`, as in `/CONTENT/biblio/publications.bib`.
  * whenever appropriate the naming template should be applied to:
    -  `publications.bib` entries.
    -  `*.qmd` files in `news`. 
    -  `*.webp` files in `news`.
    -  `*.pdf` files in `biblio/pdfs`.
  

#### Installing the site locally

  __R packages__

  ```r
  c('data.table',
  'glue',
  'bib2df',
  'bibtex',
  'wordcloud',
  'tm',
  'stringr',
  'downlit', 
  'xml2',
  'rnaturalearth',
  'pluralize' # remotes::install_github("hrbrmstr/pluralize")
  ) |>
  sapply(require, character.only = TRUE, quietly = TRUE)

  ```

  __homepage scripts__

  * `js/`: our code, plain ES modules: `my_globe.gl.js` (the globe page), `flock3d.js` and `flock.js` (the flock). Edit them directly; when you change one, bump the `?v=` where it is imported (`index.qmd`, `my_globe.gl.js` or `flock3d.js`) so browsers fetch the new version.
  * `js/vendor/`: third-party code, with its licences in `js/vendor/LICENSES.txt`. `globe.gl.js` (globe.gl and three.js, one shared copy) is built from npm in `_vendor/`. Rebuild it only to upgrade them, or when the flock needs another three.js class (add it in `_vendor/globe.gl.js`). Needs [Node.js](https://nodejs.org/):

```sh
  cd _vendor
  npm install
  npm run build
```

  __quarto extensions__

```sh
  quarto update extensions

  quarto install extension quarto-ext/fontawesome   --no-prompt
  quarto install extension schochastics/academicons --no-prompt  
  quarto install extension shafayetShafee/bsicons   --no-prompt
  quarto install extension jmgirard/embedpdf        --no-prompt
  quarto install extension quarto-journals/elsevier --no-prompt
  
```