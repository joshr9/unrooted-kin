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
  /** A player saving the player fields (portrait, own words, goals) of the character they play. */
  updateOwnCharacter(campaignId: string, characterId: string, patch: Record<string, unknown>): Promise<void>;
  uploadImage(campaignId: string, kind: AssetKind, file: File): Promise<string>;
  /** Turn a stored image path into something an <img> can show (signed URL / object URL). */
  imageUrl(path: string): Promise<string | null>;
  /** Change history (newest first). */
  recordActivity(campaignId: string, activity: Activity): Promise<void>;
  listActivity(campaignId: string, limit?: number): Promise<Activity[]>;
}

export type CampaignSummary = { id: string; name: string; worldName: string; role: Role };

export type Member = {
  user_id: string;
  role: Role;
  email: string | null;
  display_name: string | null;
  /** The character this member plays in the campaign, if linked. */
  character_id: string | null;
};

/** What a join link shows before you've joined: only the campaign's name and the Kin. */
export type JoinPreview = {
  campaignId: string;
  name: string;
  worldName: string;
  myRole: Role | null;
  myCharacterId: string | null;
  characters: { id: string; name: string; claimed: boolean }[];
};
