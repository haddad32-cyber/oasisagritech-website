import chrome from "./chrome.css";
import library from "./library.css";
import drum from "./drum.css";
import viewer from "./viewer.css";
import validation from "./validation.html";
import concepts from "./concepts.html";

const styles = {
  "/assets/css/chrome.css": ["CATALOG", chrome],
  "/studies/library.css": ["STUDIES", library],
  "/products/drumline/lab/css/style.css": ["DRUMLINE", drum],
};
function updatedHeaders(response) {
  const h = new Headers(response.headers);
  for (const key of ["etag","content-length","content-encoding","last-modified","content-range"]) h.delete(key);
  h.set("cache-control","public, max-age=120");
  h.set("x-oasis-design","field-1");
  return h;
}
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405,headers:{allow:"GET, HEAD"}});
    if(path==="/studies/validation/") return new Response(request.method==="HEAD"?null:validation,{headers:{"content-type":"text/html; charset=utf-8","x-oasis-design":"field-1"}});
    const style = styles[path];
    const service = style?.[0] ?? (path==="/studies/"?"STUDIES":"CATALOG");
    const forwarded=new Request(request.url,{headers:request.headers});
    for(const key of ["if-none-match","if-modified-since","range","if-range"])forwarded.headers.delete(key);
    const res=await env[service].fetch(forwarded);
    if(!res.ok)return res;
    const headers=updatedHeaders(res);
    if(request.method==="HEAD")return new Response(null,{headers,status:res.status});
    if(style)return new Response((await res.text())+"\n"+style[1],{headers});
    const html=new Response(res.body,{headers,status:res.status});
    if (path === "/studies/") {
      return new HTMLRewriter().on("main nav", {
        element(nav) {
          nav.prepend('<a href="#product-concepts">New product concepts</a><a href="/studies/validation/">Field validation protocols</a>', {html: true});
          nav.after(concepts, {html: true});
        }
      }).transform(html);
    }
    return new HTMLRewriter().on("style",{element(e){e.append(viewer,{html:true})}}).on("main small",{element(e){e.setInnerContent('<a href="/products/spectrafeed/">SpectraFeed</a> / Spectrum viewer',{html:true})}}).transform(html);
  }
};
