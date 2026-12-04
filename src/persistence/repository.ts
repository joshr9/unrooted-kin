import type { Activity } from "@/domain/activity";
import type { CampaignData, CollectionKey, Role } from "@/domain/schema";

export type AssetKind = "maps" | "portraits" | "locations";

/** One interface for both backends; the UI never knows which it is talking to. */
export interface CampaignRepository {
  readonly mode: "demo" | "supabase";
  load(campaignId: string): Promise<CampaignData>;
  upsert<K extends CollectionKey>(campaignId: string, key: K, records: CampaignData[K]): Promise<void>;
  /** Deleting a source record leaves a tombstone so re-running the import won't bring it back. */
  remove(campaignId: string, key: CollectionKey, ids: string[]): Promise<void>;
  tombstones(campaignId: string): Promise<Set<string>>;
  /** Replace every collection (used by confirmed JSON import). */
  replaceAll(campaignId: string, data: CampaignData): Promise<void>;
  updateCampaign(campaignId: string, patch: Partial<Pick<CampaignData["campaign"], "name" | "worldName" | "description">>): Promise<void>;
  uploadImage(campaignId: string, kind: AssetKind, file: File): Promise<string>;
  /** Turn a stored image path into something an <img> can show (signed URL / object URL). */
  imageUrl(path: string): Promise<string | null>;
  /** Change history (newest first). */
  recordActivity(campaignId: string, activity: Activity): Promise<void>;
  listActivity(campaignId: string, limit?: number): Promise<Activity[]>;
}

export type CampaignSummary = { id: string; name: string; worldName: string; role: Role };
