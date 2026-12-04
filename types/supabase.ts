export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      player_accounts: {
        Row: {
          account_name: string;
          created_at: string;
          display_color: string;
          owner_user_id: string;
          player_tag: string;
          updated_at: string;
        };
        Insert: {
          account_name?: string;
          created_at?: string;
          display_color?: string;
          owner_user_id?: string;
          player_tag: string;
          updated_at?: string;
        };
        Update: {
          account_name?: string;
          created_at?: string;
          display_color?: string;
          owner_user_id?: string;
          player_tag?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      owner_progression_backups: {
        Row: {
          client_updated_at: string | null;
          created_at: string;
          owner_user_id: string;
          revision: number;
          state: Json;
          state_schema_version: number;
          updated_at: string;
        };
        Insert: {
          client_updated_at?: string | null;
          created_at?: string;
          owner_user_id?: string;
          revision?: number;
          state: Json;
          state_schema_version: number;
          updated_at?: string;
        };
        Update: {
          client_updated_at?: string | null;
          created_at?: string;
          owner_user_id?: string;
          revision?: number;
          state?: Json;
          state_schema_version?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      progression_snapshots: {
        Row: {
          client_updated_at: string | null;
          created_at: string;
          owner_user_id: string;
          player_tag: string;
          revision: number;
          state: Json;
          state_schema_version: number;
          updated_at: string;
        };
        Insert: {
          client_updated_at?: string | null;
          created_at?: string;
          owner_user_id?: string;
          player_tag: string;
          revision?: number;
          state?: Json;
          state_schema_version: number;
          updated_at?: string;
        };
        Update: {
          client_updated_at?: string | null;
          created_at?: string;
          owner_user_id?: string;
          player_tag?: string;
          revision?: number;
          state?: Json;
          state_schema_version?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "progression_snapshots_account_fkey";
            columns: ["owner_user_id", "player_tag"];
            isOneToOne: true;
            referencedRelation: "player_accounts";
            referencedColumns: ["owner_user_id", "player_tag"];
          },
        ];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;
type DefaultSchema = DatabaseWithoutInternals[Extract<keyof DatabaseWithoutInternals, "public">];

export type Tables<
  TableName extends keyof DefaultSchema["Tables"],
> = DefaultSchema["Tables"][TableName] extends { Row: infer Row } ? Row : never;

export type TablesInsert<
  TableName extends keyof DefaultSchema["Tables"],
> = DefaultSchema["Tables"][TableName] extends { Insert: infer Insert } ? Insert : never;

export type TablesUpdate<
  TableName extends keyof DefaultSchema["Tables"],
> = DefaultSchema["Tables"][TableName] extends { Update: infer Update } ? Update : never;
