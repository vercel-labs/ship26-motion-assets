"use client";

import React from "react";
import { Button } from "@/components/ui/button";
import { useAppMode, setAppMode } from "@/lib/app-mode";

interface ToolbarProps {
  showDev: boolean;
  onToggleDev: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({ showDev, onToggleDev }) => {
  const appMode = useAppMode();
  const isDevMode = appMode === "dev";
  return (
    <div className="flex items-center justify-between border-b border-border px-4 py-2">
      <div className="flex items-center gap-2">
        <span className="text-sm font-mono font-bold tracking-tight text-foreground">
          ship26-motion
        </span>
        <span className="text-xs text-muted-foreground font-mono">
          / social promo
        </span>
      </div>
      {isDevMode && (
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAppMode("marketing")}
            className="gap-1.5 border border-dashed border-blue-600/40 text-blue-400 hover:text-blue-300"
            title="Toggle app mode (preview marketing build)"
          >
            <span className="text-xs font-mono">mode: {appMode}</span>
          </Button>
          <Button
            variant={showDev ? "secondary" : "ghost"}
            size="sm"
            onClick={onToggleDev}
            className="gap-1.5 border border-dashed border-yellow-600/40 text-yellow-500 hover:text-yellow-400"
          >
            <span className="text-xs">Dev</span>
          </Button>
        </div>
      )}
    </div>
  );
};
