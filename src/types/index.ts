export type EventStatus = "draft" | "live" | "completed";

export interface Event {
  id: number;
  title: string;
  participant_count: number;
  bracket_size: 8 | 16 | 32 | 64;
  required_entries: number;
  entries_per_person: string;
  status: EventStatus;
  created_at: string;
  thumbnail_url?: string | null;
  memo?: string | null;
}

export interface Entry {
  id: number;
  event_id: number;
  title: string;
  description: string | null;
  image_url: string | null;
}

export interface Match {
  id: number;
  event_id: number;
  round: number;
  entry1_id: number;
  entry2_id: number;
  winner_id: number | null;
  created_at: string;
}
