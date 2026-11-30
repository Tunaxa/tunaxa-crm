import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";

export const DEFAULT_MAX_SIZE = 20 * 1024 * 1024;

export type FileUploadStatus = "ready" | "uploading" | "uploaded" | "error";

export interface UploadedFile {
  id: string;
  url: string;
}

export interface FileUploadItem {
  id: string;
  file: File;
  status: FileUploadStatus;
  progress: number;
  preview?: string;
  uploaded?: UploadedFile;
  error?: string;
}

export interface FileUploadProps {
  accept?: string;
  disabled?: boolean;
  multiple?: boolean;
  maxFiles?: number;
  maxSize?: number;
  contactId?: string;
  dealId?: string;
  endpoint?: string;
  onChange?: (items: FileUploadItem[]) => void;
  onUpload?: (files: UploadedFile[]) => void;
  className?: string;
}

interface SelectionOptions {
  accept?: string;
  multiple?: boolean;
  maxFiles?: number;
  maxSize?: number;
}

interface SelectionResult {
  items: FileUploadItem[];
  overflow: number;
  error?: string;
}

interface UploadOptions {
  endpoint?: string;
  contactId?: string;
  dealId?: string;
  signal?: AbortSignal;
}

let itemSequence = 0;

export function matchesAccept(
  file: Pick<File, "name" | "type">,
  accept?: string,
): boolean {
  if (!accept?.trim()) return true;
  return accept.split(",").some((entry) => {
    const rule = entry.trim().toLowerCase();
    if (!rule) return false;
    if (rule.startsWith(".")) return file.name.toLowerCase().endsWith(rule);
    if (rule.endsWith("/*")) return file.type.toLowerCase().startsWith(rule.slice(0, -1));
    return file.type.toLowerCase() === rule;
  });
}

export function validateFile(
  file: Pick<File, "name" | "size" | "type">,
  maxSize = DEFAULT_MAX_SIZE,
): string | undefined {
  if (file.size > maxSize) {
    const sizeInMb = Math.floor(maxSize / (1024 * 1024));
    return `File too large. Maximum size is ${sizeInMb} MB.`;
  }
  return undefined;
}

function createItem(file: File, options: SelectionOptions): FileUploadItem {
  const id = `file-${++itemSequence}`;
  const error =
    (!matchesAccept(file, options.accept) && "File type not allowed.") ||
    validateFile(file, options.maxSize);
  const preview = file.type.startsWith("image/")
    ? URL.createObjectURL(file)
    : undefined;
  return {
    id,
    file,
    status: error ? "error" : "ready",
    progress: 0,
    preview,
    error,
  };
}

export function buildSelection(
  files: File[],
  options: SelectionOptions = {},
): SelectionResult {
  const limit = options.multiple ? options.maxFiles : 1;
  const selectedFiles = limit ? files.slice(0, limit) : files;
  const overflow = files.length - selectedFiles.length;
  const items = selectedFiles.map((file) => createItem(file, options));
  const error = overflow
    ? `You can select up to ${limit} files.`
    : undefined;
  return { items, overflow, error };
}

export function revokeAllPreviews(items: FileUploadItem[]): void {
  for (const item of items) {
    if (item.preview) URL.revokeObjectURL(item.preview);
  }
}

export function removeItem(
  items: FileUploadItem[],
  id: string,
): FileUploadItem[] {
  const removed = items.find((item) => item.id === id);
  if (removed?.preview) URL.revokeObjectURL(removed.preview);
  return items.filter((item) => item.id !== id);
}

export function replaceSelection(
  current: FileUploadItem[],
  files: File[],
  options: SelectionOptions = {},
): SelectionResult {
  const next = buildSelection(files, options);
  if (options.multiple) {
    return {
      ...next,
      items: [...current, ...next.items],
    };
  }
  revokeAllPreviews(current);
  return next;
}

export function handleDropzoneKeyDown(
  event: Pick<KeyboardEvent, "key" | "preventDefault">,
  openPicker: () => void,
  disabled = false,
): void {
  if (disabled || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  openPicker();
}

export function markUploading(
  items: FileUploadItem[],
  ids: string[],
): FileUploadItem[] {
  const selected = new Set(ids);
  return items.map((item) =>
    selected.has(item.id)
      ? { ...item, status: "uploading", progress: 0, error: undefined }
      : item,
  );
}

export function markUploaded(
  items: FileUploadItem[],
  ids: string[],
  uploaded: UploadedFile[],
): FileUploadItem[] {
  const uploadedById = new Map(ids.map((id, index) => [id, uploaded[index]]));
  return items.map((item) => {
    if (!uploadedById.has(item.id)) return item;
    return {
      ...item,
      status: "uploaded",
      progress: 100,
      uploaded: uploadedById.get(item.id),
      error: undefined,
    };
  });
}

export function markUploadFailed(
  items: FileUploadItem[],
  ids: string[],
  error: string,
): FileUploadItem[] {
  const selected = new Set(ids);
  return items.map((item) =>
    selected.has(item.id)
      ? { ...item, status: "error", progress: 0, error }
      : item,
  );
}

export function fileUploadStatusLabel(
  item: FileUploadItem,
  uploadOnSelect: boolean,
): string {
  if (item.status === "uploading") return "Uploading…";
  if (item.status === "uploaded") return "Uploaded";
  if (item.status === "error") return "Upload failed";
  return uploadOnSelect ? "Ready to upload" : "Selected";
}

export function toUploadErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "Upload failed.";
}

export async function uploadFiles(
  files: File[],
  options: UploadOptions = {},
): Promise<UploadedFile[]> {
  const body = new FormData();
  for (const file of files) body.append("files", file);
  if (options.contactId) body.append("contact", options.contactId);
  if (options.dealId) body.append("deal", options.dealId);

  const endpoint = options.endpoint ?? "/uploads";
  const path = endpoint.startsWith("/api/")
    ? endpoint.slice("/api".length)
    : endpoint;
  return api<UploadedFile[]>(path, {
    method: "POST",
    body,
    signal: options.signal,
  });
}

export function FileUploadItemView({
  item,
  onRemove,
  uploadOnSelect = false,
}: {
  item: FileUploadItem;
  onRemove?: () => void;
  uploadOnSelect?: boolean;
}) {
  return (
    <div className="file-upload-item">
      {item.preview && (
        <img src={item.preview} alt="" className="file-upload-preview" />
      )}
      <div className="file-upload-details">
        <span>{item.file.name}</span>
        <span>{fileUploadStatusLabel(item, uploadOnSelect)}</span>
        {item.error && (
          <span role="alert" aria-live="polite">
            {item.error}
          </span>
        )}
        <div
          role="progressbar"
          aria-label={`Upload progress for ${item.file.name}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={item.progress}
        >
          <span style={{ width: `${item.progress}%` }} />
        </div>
      </div>
      {onRemove && (
        <button
          type="button"
          aria-label={`Remove ${item.file.name}`}
          onClick={onRemove}
        >
          Remove
        </button>
      )}
    </div>
  );
}

export default function FileUpload({
  accept,
  disabled = false,
  multiple = false,
  maxFiles,
  maxSize = DEFAULT_MAX_SIZE,
  contactId,
  dealId,
  endpoint,
  onChange,
  onUpload,
  className,
}: FileUploadProps) {
  const [items, setItems] = useState<FileUploadItem[]>([]);
  const [selectionError, setSelectionError] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(
    () => () => revokeAllPreviews(itemsRef.current),
    [],
  );

  const updateItems = (next: FileUploadItem[]) => {
    itemsRef.current = next;
    setItems(next);
    onChange?.(next);
  };
  const openPicker = () => inputRef.current?.click();
  const selectFiles = (files: File[]) => {
    const result = replaceSelection(itemsRef.current, files, {
      accept,
      maxSize,
      maxFiles,
      multiple,
    });
    setSelectionError(result.error);
    updateItems(result.items);
  };

  const uploadReadyItems = async () => {
    const ready = itemsRef.current.filter((item) => item.status === "ready");
    if (ready.length === 0) return;
    const ids = ready.map((item) => item.id);
    updateItems(markUploading(itemsRef.current, ids));
    try {
      const uploaded = await uploadFiles(
        ready.map((item) => item.file),
        { endpoint, contactId, dealId },
      );
      const next = markUploaded(itemsRef.current, ids, uploaded);
      updateItems(next);
      onUpload?.(uploaded);
    } catch (error) {
      updateItems(markUploadFailed(itemsRef.current, ids, toUploadErrorMessage(error)));
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) selectFiles(Array.from(event.dataTransfer.files));
  };

  return (
    <div className={className}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={() => !disabled && openPicker()}
        onKeyDown={(event) =>
          handleDropzoneKeyDown(event, openPicker, disabled)
        }
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
      >
        Choose files or drop them here
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        hidden
        onChange={(event) => {
          selectFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = "";
        }}
      />
      {selectionError && <p role="status">{selectionError}</p>}
      {items.map((item) => (
        <FileUploadItemView
          key={item.id}
          item={item}
          onRemove={() => updateItems(removeItem(itemsRef.current, item.id))}
        />
      ))}
      {items.some((item) => item.status === "ready") && (
        <button type="button" disabled={disabled} onClick={uploadReadyItems}>
          Upload
        </button>
      )}
    </div>
  );
}