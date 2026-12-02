import { afterAll } from "vitest";
import { removeCreatedSupabaseUsers } from "./supabase.js";

afterAll(removeCreatedSupabaseUsers);
