import React from "react";

// ── Prop schema types ──

export type ModulePropType = "number" | "string" | "boolean" | "select" | "color";

interface ModulePropDefBase {
  key: string;
  label: string;
  type: ModulePropType;
}

export interface NumberPropDef extends ModulePropDefBase {
  type: "number";
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface StringPropDef extends ModulePropDefBase {
  type: "string";
  default: string;
  placeholder?: string;
}

export interface BooleanPropDef extends ModulePropDefBase {
  type: "boolean";
  default: boolean;
}

export interface SelectPropDef extends ModulePropDefBase {
  type: "select";
  options: { value: string; label: string }[];
  default: string;
}

export interface ColorPropDef extends ModulePropDefBase {
  type: "color";
  default: string;
}

export type ModulePropDef =
  | NumberPropDef
  | StringPropDef
  | BooleanPropDef
  | SelectPropDef
  | ColorPropDef;

// ── Module definition ──

export interface ModuleDefinition {
  id: string;
  name: string;
  description?: string;
  thumbnail?: string;
  propDefs: ModulePropDef[];
  component: React.ComponentType<Record<string, unknown>>;
}

// ── Registry ──

import { SpriteHeads } from "@/remotion/modules/sprite-heads";

export const MODULE_REGISTRY: ModuleDefinition[] = [
  SpriteHeads,
];

// ── Helpers ──

export function getModuleById(id: string): ModuleDefinition | undefined {
  return MODULE_REGISTRY.find((m) => m.id === id);
}

export function getDefaultProps(def: ModuleDefinition): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const prop of def.propDefs) {
    result[prop.key] = prop.default;
  }
  return result;
}
