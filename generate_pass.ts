import { hashPassword } from "./packages/database/dist/security/password.js";

async function main() {
    const hash = await hashPassword("12345678");
    console.log(hash);
}

main();
