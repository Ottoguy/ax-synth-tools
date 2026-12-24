// Copy the generated model and the bundled font from app/ (their single source) into public/
// before every build: Angular only serves assets inside its own workspace.
import { cpSync, mkdirSync } from "node:fs";
mkdirSync("public/fonts", { recursive: true });
cpSync("../app/model.json", "public/model.json");
cpSync("../app/fonts", "public/fonts", { recursive: true });
