import jwt from "jsonwebtoken";

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32 || value === "onside-jwt-secret-change-in-production") {
    throw new Error("JWT_SECRET must be a unique secret with at least 32 characters");
  }
  return value;
}

export interface UserPayload {
  id: string;
  email: string;
  name: string;
  role: "super_admin" | "user";
}

export function signToken(payload: UserPayload): string {
  return jwt.sign(payload, secret(), { algorithm: "HS256", expiresIn: "7d" });
}

export function verifyToken(token: string): UserPayload | null {
  try {
    return jwt.verify(token, secret(), { algorithms: ["HS256"] }) as UserPayload;
  } catch {
    return null;
  }
}
