import "@testing-library/jest-dom";
import { vi } from "vitest";

vi.mock("expo-sqlite/localStorage/install", () => ({}));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => undefined),
  deleteItemAsync: vi.fn(async () => undefined),
}));
vi.mock("expo-file-system", () => ({
  Directory: class {
    exists = false;
    create() {}
  },
  File: class {
    exists = false;
    size = 0;
    extension = "";
    copy() {}
    delete() {}
  },
  Paths: { document: "/mock-document" },
}));
