// Copy the generated model and the bundled font from app/ (their single source) into public/
// before every build: Angular only serves assets inside its own workspace.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
mkdirSync("public/fonts", { recursive: true });
cpSync("../app/model.json", "public/model.json");
cpSync("../app/fonts", "public/fonts", { recursive: true });
// the "Start here" help page: app/index.html's <template id="helptext"> (one text for both editors)
const html = readFileSync("../app/index.html", "utf8"), m = /<template id="helptext">([\s\S]*?)<\/template>/.exec(html);
if (!m) throw new Error("app/index.html: <template id=helptext> not found");
writeFileSync("public/help.html", m[1]);
// the classic (vanilla JS) editor as a backup at classic/, until web/ has been tried on the synth
// (the same files pages.yml used to publish); app/ stays its single source
rmSync("public/classic", { recursive: true, force: true });
mkdirSync("public/classic", { recursive: true });
for (const f of readdirSync("../app")) if (/^(index\.html|style\.css|model\.json|[\w-]+\.js)$/.test(f)) cpSync(`../app/${f}`, `public/classic/${f}`);
cpSync("../app/fonts", "public/classic/fonts", { recursive: true });
