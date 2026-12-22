import type { ReactNode } from 'react';

// Pure formatting helpers shared by the detail screens. Server-safe.

export function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">{label}</p>
      <div className="break-words text-sm text-zinc-200">{value ?? <span className="text-zinc-600">-</span>}</div>
    </div>
  );
}

function truncateText(value: string, limit = 140): string {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit - 1)}...`;
}

export function sanitizeMetadataForDisplay(metadata: unknown): unknown {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return metadata;
  }

  return Object.entries(metadata as Record<string, unknown>).reduce<Record<string, unknown>>((acc, [key, value]) => {
    if ((key === 'html' || key === 'text' || key === 'previewHtml' || key === 'previewText') && typeof value === 'string') {
      acc[key] = `[${value.length} chars hidden]`;
      return acc;
    }

    if (key === 'note' && typeof value === 'string') {
      acc[key] = truncateText(value, 220);
      return acc;
    }

    acc[key] = value;
    return acc;
  }, {});
}

export function stringifyMetadata(metadata: unknown): string {
  return JSON.stringify(sanitizeMetadataForDisplay(metadata), null, 2);
}
