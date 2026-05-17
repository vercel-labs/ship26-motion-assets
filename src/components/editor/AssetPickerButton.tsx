"use client";

import React, { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ASSET_REGISTRY, type Asset, type AssetCategory } from "@/lib/assets";

interface AssetPickerButtonProps {
  categories: AssetCategory[];
  onSelect: (asset: Asset) => void;
}

export const AssetPickerButton: React.FC<AssetPickerButtonProps> = ({
  categories,
  onSelect,
}) => {
  const [open, setOpen] = useState(false);
  const assets = ASSET_REGISTRY.filter((a) =>
    categories.includes(a.category),
  );

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 w-9 p-0 shrink-0"
          title="Pick from asset library"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="z-50 w-56 max-h-64 overflow-y-auto rounded-md border border-border bg-zinc-900 p-1.5 shadow-md"
          side="bottom"
          align="end"
          sideOffset={4}
        >
          <div className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground px-1.5 py-1">
            Assets
          </div>
          {assets.length === 0 ? (
            <p className="text-[10px] font-mono text-muted-foreground px-1.5 py-2 text-center">No assets</p>
          ) : assets.map((asset) => (
            <button
              key={asset.id}
              className="flex items-center gap-2 w-full rounded px-1.5 py-1.5 hover:bg-accent text-left"
              onClick={() => {
                onSelect(asset);
                setOpen(false);
              }}
            >
              <div className="h-6 w-6 flex items-center justify-center shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={asset.thumbnail}
                  alt={asset.name}
                  loading="lazy"
                  className="max-h-6 max-w-6 object-contain invert"
                />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-mono text-foreground truncate">
                  {asset.name}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground truncate">
                  {"src" in asset ? asset.src : asset.folder}
                </span>
              </div>
            </button>
          ))}
        </Popover.Content>

      </Popover.Portal>
    </Popover.Root>
  );
};
