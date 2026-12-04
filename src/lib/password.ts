import { hash, verify, type Options } from "@node-rs/argon2";
const options: Options = { memoryCost: 65_536, timeCost: 3, parallelism: 4, outputLen: 32, algorithm: 2 };
export const hashPassword = (password: string) => hash(password, options);
export const verifyPassword = ({ password, hash: storedHash }: { password: string; hash: string }) => verify(storedHash, password, options);