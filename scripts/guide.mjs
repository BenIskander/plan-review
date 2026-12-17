// Render the two maintained plain-text guides into standalone offline pages.
// The source remains Markdown. This is a build-time subset for those guides.
const encodeHTML = (text) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const tick = String.fromCharCode(96);
function inline(text) {
  const token = new RegExp(
    tick + "[^" + tick + "]*" + tick + "|\\*\\*[^*]+\\*\\*|\\[[^\\]]+\\]\\([^)]+\\)",
    "g",
  );
  let result = "",
    at = 0;
  for (const item of text.matchAll(token)) {
    result += encodeHTML(text.slice(at, item.index));
    const value = item[0];
    if (value.startsWith(tick)) result += "<code>" + encodeHTML(value.slice(1, -1)) + "</code>";
    else if (value.startsWith("**")) result += "<strong>" + encodeHTML(value.slice(2, -2)) + "</strong>";
    else {
      const parts = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(value);
      const url = parts[2]
        .replace(/^OFFLINE\.md/, "offline.html")
        .replace(/^FIELD-GUIDE\.md/, "guide.html")
        .replace(/^README\.md/, "guide.html");
      if (!/^(?:https:\/\/[^\s<>"']+|#[\w-]+|(?:[\w.-]+\/)*[\w.-]+(?:#[\w-]+)?)$/.test(url))
        throw Error("Unexpected guide link");
      result += '<a href="' + encodeHTML(url) + '">' + encodeHTML(parts[1]) + "</a>";
    }
    at = item.index + value.length;
  }
  return result + encodeHTML(text.slice(at));
}
export function guide(markdown, version) {
  const lines = markdown.split(/\r?\n/),
    body = [];
  let list = "";
  const closeList = () => {
    if (list) {
      body.push("</" + list + ">");
      list = "";
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      closeList();
      continue;
    }
    if (line.startsWith(tick.repeat(3))) {
      closeList();
      const code = [];
      while (++i < lines.length && !lines[i].startsWith(tick.repeat(3))) code.push(lines[i]);
      body.push("<pre><code>" + encodeHTML(code.join("\n")) + "</code></pre>");
    } else if (/^#{1,6} /.test(line)) {
      closeList();
      const [, hash, title] = /^(#+) (.*)$/.exec(line);
      const id = title
        .toLowerCase()
        .replace(/[^\w -]/g, "")
        .replace(/ /g, "-");
      body.push(
        "<h" + hash.length + ' id="' + encodeHTML(id) + '">' + inline(title) + "</h" + hash.length + ">",
      );
    } else if (/^\|/.test(line) && /^\|(?:[ :|-]+)\|$/.test(lines[i + 1] ?? "")) {
      closeList();
      const cells = (text) =>
        text
          .split("|")
          .slice(1, -1)
          .map((x) => x.trim());
      body.push(
        '<div class="table"><table><thead><tr>' +
          cells(line)
            .map((x) => '<th scope="col">' + inline(x) + "</th>")
            .join("") +
          "</tr></thead><tbody>",
      );
      i++;
      while (/^\|/.test(lines[i + 1] ?? ""))
        body.push(
          "<tr>" +
            cells(lines[++i])
              .map((x) => "<td>" + inline(x) + "</td>")
              .join("") +
            "</tr>",
        );
      body.push("</tbody></table></div>");
    } else if (/^(?:- |\d+\. )/.test(line)) {
      const ordered = /^\d/.test(line),
        type = ordered ? "ol" : "ul";
      if (list !== type) {
        closeList();
        list = type;
        body.push("<" + type + ">");
      }
      body.push("<li>" + inline(line.replace(/^(?:- |\d+\. )/, "")) + "</li>");
    } else {
      closeList();
      const paragraph = [line];
      while (
        lines[i + 1]?.trim() &&
        !/^(?:#|- |\d+\. |\|)/.test(lines[i + 1]) &&
        !lines[i + 1].startsWith(tick.repeat(3))
      )
        paragraph.push(lines[++i]);
      body.push("<p>" + inline(paragraph.join(" ")) + "</p>");
    }
  }
  closeList();
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta name="referrer" content="no-referrer">',
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">",
    "<title>Plan Review " + encodeHTML(version) + " · Guide</title>",
    "<style>",
    ":root{font-family:system-ui,sans-serif;color:#20364a;background:#f3f6f8;color-scheme:light dark}*{box-sizing:border-box}body{margin:0}header,main,footer{max-width:1000px;margin:auto;padding:20px 28px}header,footer{font-size:13px}header{display:flex;gap:24px;flex-wrap:wrap}main{background:white;border:1px solid #d4dee8;border-radius:6px;font-size:15px;line-height:1.65}h1{font-size:29px}h2{font-size:21px;margin-top:36px}h3{font-size:18px}a{color:#075bac;text-underline-offset:3px}a:focus-visible{outline:3px solid #176ac5;outline-offset:3px}code{font-size:.94em;background:#edf2f7;padding:1px 4px;border-radius:3px}pre{overflow:auto;padding:16px;background:#edf2f7}.table{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px}th,td{padding:10px;text-align:left;vertical-align:top;border:1px solid #d4dee8}li{margin:10px 0}footer{color:#486078}h1,h2,h3{scroll-margin-top:20px}@media(max-width:640px){header,main,footer{padding:16px}main{border-radius:0}h1{font-size:25px}}@media(prefers-color-scheme:dark){:root{color:#e3ebf5;background:#121e2b}main{background:#1c2b3c;border-color:#496075}a{color:#9bcfff}code,pre{background:#101f30}th,td{border-color:#496075}footer{color:#bdcddd}}",
    "</style></head><body>",
    '<header aria-label="Guide navigation"><strong>Plan Review v' +
      encodeHTML(version) +
      '</strong><a href="./guide.html">Field guide</a><a href="./offline.html">Setup and recovery</a></header>',
    "<main>" + body.join("\n") + "</main>",
    "<footer>Maintained by Ben Iskander. MIT license. Includes AI-generated contributions. Check findings against the issued documents.</footer>",
    "</body></html>",
  ].join("\n");
}
