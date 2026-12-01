# oasisagritech.org

Source for [oasisagritech.org](https://oasisagritech.org), the Oasis Agritech product site. It is a static site with no build step, served by Cloudflare Workers static assets.

## Layout

```
site/                      everything that is published
  index.html               home page and product list
  404.html                 page shown for unknown addresses
  assets/                  shared CSS, JS, images and the three.js bundle
  data/products.json       product list used on the home page
  products/<name>/         one folder per product page
    index.html
    *.js                   the in-browser lab, analyser and 3D model
    kit/                   build kit files shown on the page
  downloads/<name>-kit.zip zipped copy of each kit
  sitemap.xml, robots.txt, _headers, _redirects
tools/build_kits.py        rebuilds kit manifests and zips
wrangler.jsonc             Cloudflare deploy settings
```

Products and their source repositories:

- [PTADSP](https://oasisagritech.org/products/ptadsp/), Precision Transboundary Animal Disease Surveillance Platform: [ptadsp-observation-tools](https://github.com/haddad32-cyber/ptadsp-observation-tools)
- [Fish activity monitor](https://oasisagritech.org/products/fish/): [oasis-fish-monitoring](https://github.com/haddad32-cyber/oasis-fish-monitoring)
- [Poultry sound monitor](https://oasisagritech.org/products/chicken/): [oasis-chicken-sounds-monitoring](https://github.com/haddad32-cyber/oasis-chicken-sounds-monitoring)
- [PivotEye](https://oasisagritech.org/products/pivoteye/), pivot-mounted potato field scanner: [oasis-pivoteye](https://github.com/haddad32-cyber/oasis-pivoteye)
- [Drumline](https://oasisagritech.org/products/drumline/), ant vibration listening and insect pest detection: [oasis-drumline](https://github.com/haddad32-cyber/oasis-drumline). Its page is served by a separate overlay Worker (`oasis-drumline`) and is not in `site/` yet.

## Work on it

```
cd site && python3 -m http.server 8000     # preview at http://localhost:8000
python3 tools/build_kits.py                # after changing any file in a kit/ folder
npx wrangler deploy                        # publish to oasisagritech.org
```

## Add a product

1. Copy an existing folder under `site/products/` and rename it.
2. Put its kit files in `kit/`, add it to `PRODUCTS` in `tools/build_kits.py`, and run the script.
3. Add it to `site/data/products.json`, the home page, and `site/sitemap.xml`.

## License

MIT, see [LICENSE](LICENSE).
