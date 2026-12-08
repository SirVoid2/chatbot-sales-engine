import JSZip from "jszip";
import { readFile } from "node:fs/promises";
import path from "node:path";
export function snippet(base: string, id: string) {
  return `<script src="${base}/widget.js" data-chatbot="${id}" data-host="${base}" defer></script>`;
}
export async function createZip(base: string, id: string, config: unknown) {
  const archive = new JSZip();
  const zip = archive.folder("website-chatbot")!;
  zip.file("install-snippet.html", snippet(base, id));
  zip.file(
    "widget.js",
    await readFile(path.join(process.cwd(), "public/widget.js")),
  );
  zip.file(
    "widget.css",
    await readFile(path.join(process.cwd(), "public/widget.css")),
  );
  zip.file(
    "config.json",
    JSON.stringify({ chatbot_id: id, host: base, config }, null, 2),
  );
  zip.file(
    "README.md",
    "# Your custom website chatbot\n\nOne-time purchase: $200 USD. The widget uses your hosted tenant-specific endpoint. No API secrets are included.",
  );
  zip.file(
    "INSTALLATION.md",
    `# Installation\n\n1. Open install-snippet.html in a text editor and copy the script.\n2. Paste it into your site-wide footer before </body>. In WordPress use a footer code field. In Squarespace use Footer Code Injection.\n3. Publish the page and open it on the website you registered. Open the chat bubble and ask how to contact your business. For domain or knowledge changes, email therydesolutions@gmail.com.\n\nYour installation snippet:\n\n${snippet(base, id)}\n\nThe hosted widget loads its own styles in a shadow root. If self hosting widget.js, preserve data-host. Allow the host in your website CSP script-src, style-src and connect-src.\n\nUnknown questions escalate to the official contact page. Lead capture requires explicit consent. Remove the script to uninstall. Never put Groq credentials on your website.`,
  );
  return archive.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

