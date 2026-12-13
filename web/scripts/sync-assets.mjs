// Copy the generated model and the bundled font from app/ (their single source) into public/
// before every build: Angular only serves assets inside its own workspace.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("public/fonts", { recursive: true });
cpSync("../app/model.json", "public/model.json");
cpSync("../app/fonts", "public/fonts", { recursive: true });
// the "Start here" help page: app/index.html's <template id="helptext"> (one text for both editors)
const html = readFileSync("../app/index.html", "utf8"), m = /<template id="helptext">([\s\S]*?)<\/template>/.exec(html);
if (!m) throw new Error("app/index.html: <template id=helptext> not found");
writeFileSync("public/help.html", m[1]);
