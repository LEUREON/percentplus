import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const algorithm = "scrypt";
const cost = 16_384;
const blockSize = 8;
const parallelization = 1;
const keyLength = 64;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keyLength,
      { N: cost, p: parallelization, r: blockSize },
      (error, key) => {
        if (error !== null) {
          reject(error);
          return;
        }

        resolve(key);
      }
    );
  });
}

export function assertPasswordPolicy(password: string): void {
  if (password.length < 5 || password.length > 128) {
    throw new Error("Password must contain from 5 to 128 characters.");
  }
}

export async function hashPassword(password: string): Promise<string> {
  assertPasswordPolicy(password);

  const salt = randomBytes(16);
  const hash = await deriveKey(password, salt);

  return [
    algorithm,
    cost.toString(),
    blockSize.toString(),
    parallelization.toString(),
    salt.toString("hex"),
    hash.toString("hex")
  ].join("$");
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const [name, costValue, blockSizeValue, parallelizationValue, saltHex, hashHex, extra] =
    encodedHash.split("$");

  if (
    name !== algorithm ||
    costValue !== cost.toString() ||
    blockSizeValue !== blockSize.toString() ||
    parallelizationValue !== parallelization.toString() ||
    saltHex === undefined ||
    !/^[0-9a-f]{32}$/.test(saltHex) ||
    hashHex === undefined ||
    !/^[0-9a-f]{128}$/.test(hashHex) ||
    extra !== undefined
  ) {
    return false;
  }

  const expected = Buffer.from(hashHex, "hex");
  const actual = await deriveKey(password, Buffer.from(saltHex, "hex"));

  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
