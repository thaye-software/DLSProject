import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { Gateway } from "./gateway.js";
import { compose } from "./stack.js";
import { supabaseSignsUp } from "./supabase.js";

export type Identity = { id: string; email: string; username: string; accessToken: string };
export type Customer = Identity & { api: Gateway };

export function anonymousVisitor(): Gateway {
  return new Gateway(null);
}

export function signedInAs(identity: Identity): Gateway {
  return new Gateway(identity.accessToken);
}

// A Supabase account without a profile in Users yet, like a visitor who just confirmed their email.
export async function newIdentity(): Promise<Identity> {
  const label = randomUUID();
  // Resend's test inbox accepts every +label and reports the email as delivered, so no real person gets mail.
  const user = await supabaseSignsUp(`delivered+${label}@resend.dev`);
  return { ...user, username: `st${label.replaceAll("-", "").slice(0, 16)}` };
}

export async function signUp(): Promise<Customer> {
  const identity = await newIdentity();
  const api = signedInAs(identity);
  const created = await api.call("POST", "/v1/users", { body: { username: identity.username } });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return { ...identity, api };
}

export async function signUpAdmin(): Promise<Customer> {
  const admin = await signUp();
  await compose(["exec", "-T", "users-db", "psql", "-U", "users", "-d", "users", "-c", `UPDATE users SET role = 'admin' WHERE id = '${admin.id}'`]);
  return admin;
}
