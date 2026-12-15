export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      bots: {
        Row: {
          created_at: string
          description: string | null
          id: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
        }
        Relationships: []
      }
      clock_heartbeat: {
        Row: {
          id: boolean
          last_tick_at: string
        }
        Insert: {
          id?: boolean
          last_tick_at: string
        }
        Update: {
          id?: boolean
          last_tick_at?: string
        }
        Relationships: []
      }
      game_moves: {
        Row: {
          created_at: string
          game_id: string
          move: Json
          round: number
          seat: number
          version: number
        }
        Insert: {
          created_at?: string
          game_id: string
          move: Json
          round: number
          seat: number
          version: number
        }
        Update: {
          created_at?: string
          game_id?: string
          move?: Json
          round?: number
          seat?: number
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "game_moves_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_notices: {
        Row: {
          attempts: number
          changed_at: string
          created_at: string
          game_id: string
          is_lobby: boolean
          is_start: boolean
          live_message_id: number | null
          live_seats: number[] | null
          not_before: string | null
          notified_at_0: string | null
          notified_at_1: string | null
          version: number
        }
        Insert: {
          attempts?: number
          changed_at: string
          created_at?: string
          game_id: string
          is_lobby?: boolean
          is_start?: boolean
          live_message_id?: number | null
          live_seats?: number[] | null
          not_before?: string | null
          notified_at_0?: string | null
          notified_at_1?: string | null
          version: number
        }
        Update: {
          attempts?: number
          changed_at?: string
          created_at?: string
          game_id?: string
          is_lobby?: boolean
          is_start?: boolean
          live_message_id?: number | null
          live_seats?: number[] | null
          not_before?: string | null
          notified_at_0?: string | null
          notified_at_1?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "game_notices_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: true
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      game_players: {
        Row: {
          display_name: string
          game_id: string
          joined_at: string
          kind: string
          seat: number
          telegram_user_id: number | null
        }
        Insert: {
          display_name: string
          game_id: string
          joined_at?: string
          kind: string
          seat: number
          telegram_user_id?: number | null
        }
        Update: {
          display_name?: string
          game_id?: string
          joined_at?: string
          kind?: string
          seat?: number
          telegram_user_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "game_players_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "game_players_telegram_user_id_fkey"
            columns: ["telegram_user_id"]
            isOneToOne: false
            referencedRelation: "telegram_users"
            referencedColumns: ["id"]
          },
        ]
      }
      game_presence: {
        Row: {
          game_id: string
          seen_at: string
          telegram_user_id: number
        }
        Insert: {
          game_id: string
          seen_at?: string
          telegram_user_id: number
        }
        Update: {
          game_id?: string
          seen_at?: string
          telegram_user_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "game_presence_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: false
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        Insert: {
          bot_id: string
          bot_level?: string | null
          chat_id?: number | null
          chat_instance?: string | null
          clock_ms_0?: number | null
          clock_ms_1?: number | null
          clock_pause?: string | null
          clock_seat?: number | null
          clock_since?: string | null
          created_at?: string
          created_by: number
          end_reason?: string | null
          game_type: string
          id?: string
          inline_message_id?: string | null
          lobby_deadline?: string | null
          lobby_ready?: number[] | null
          message_id?: number | null
          message_thread_id?: number | null
          mode?: string | null
          rendered_version?: number | null
          result?: string | null
          round?: number
          state: Json
          state_public?: boolean
          status?: string
          time_control?: Json | null
          updated_at?: string
          version?: number
          winner_seat?: number | null
        }
        Update: {
          bot_id?: string
          bot_level?: string | null
          chat_id?: number | null
          chat_instance?: string | null
          clock_ms_0?: number | null
          clock_ms_1?: number | null
          clock_pause?: string | null
          clock_seat?: number | null
          clock_since?: string | null
          created_at?: string
          created_by?: number
          end_reason?: string | null
          game_type?: string
          id?: string
          inline_message_id?: string | null
          lobby_deadline?: string | null
          lobby_ready?: number[] | null
          message_id?: number | null
          message_thread_id?: number | null
          mode?: string | null
          rendered_version?: number | null
          result?: string | null
          round?: number
          state?: Json
          state_public?: boolean
          status?: string
          time_control?: Json | null
          updated_at?: string
          version?: number
          winner_seat?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "games_bot_id_fkey"
            columns: ["bot_id"]
            isOneToOne: false
            referencedRelation: "bots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "telegram_users"
            referencedColumns: ["id"]
          },
        ]
      }
      message_renders: {
        Row: {
          attempts: number
          created_at: string
          game_id: string
          not_before: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          game_id: string
          not_before?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          game_id?: string
          not_before?: string
        }
        Relationships: [
          {
            foreignKeyName: "message_renders_game_id_fkey"
            columns: ["game_id"]
            isOneToOne: true
            referencedRelation: "games"
            referencedColumns: ["id"]
          },
        ]
      }
      telegram_users: {
        Row: {
          created_at: string
          first_name: string
          id: number
          language_code: string | null
          updated_at: string
          username: string | null
        }
        Insert: {
          created_at?: string
          first_name: string
          id: number
          language_code?: string | null
          updated_at?: string
          username?: string | null
        }
        Update: {
          created_at?: string
          first_name?: string
          id?: number
          language_code?: string | null
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_metrics: { Args: { p_days: number }; Returns: Json }
      attach_message: {
        Args: {
          p_chat_id: number
          p_game_id: string
          p_message_id: number
          p_message_thread_id?: number
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      claim_notices: {
        Args: { p_lease_seconds?: number; p_limit?: number }
        Returns: {
          attempts: number
          changed_at: string
          created_at: string
          game_id: string
          is_lobby: boolean
          is_start: boolean
          live_message_id: number | null
          live_seats: number[] | null
          not_before: string | null
          notified_at_0: string | null
          notified_at_1: string | null
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "game_notices"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_renders: {
        Args: { p_lease_seconds?: number; p_limit?: number }
        Returns: {
          attempts: number
          created_at: string
          game_id: string
          not_before: string
        }[]
        SetofOptions: {
          from: "*"
          to: "message_renders"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      clear_presence: {
        Args: { p_game_id: string; p_telegram_user_id: number }
        Returns: undefined
      }
      clock_left_ms: {
        Args: {
          p_at: string
          p_game: Database["public"]["Tables"]["games"]["Row"]
        }
        Returns: number
      }
      clock_tick: { Args: never; Returns: Record<string, unknown> }
      compensate_clock_gap: { Args: never; Returns: number }
      create_game: {
        Args: {
          p_bot_id: string
          p_bot_level?: string
          p_chat_instance?: string
          p_created_by: number
          p_game_type: string
          p_inline_message_id?: string
          p_mode?: string
          p_players: Json
          p_state: Json
          p_state_public?: boolean
          p_status: string
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      drop_notice: {
        Args: { p_game_id: string; p_version: number }
        Returns: undefined
      }
      enqueue_render: {
        Args: { p_delay_seconds?: number; p_game_id: string }
        Returns: undefined
      }
      expire_games: {
        Args: { p_idle?: string; p_waiting?: string }
        Returns: number
      }
      flag_game: {
        Args: { p_game_id: string }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      flag_locked_game: {
        Args: { p_game_id: string }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      game_clock: {
        Args: { p_game: Database["public"]["Tables"]["games"]["Row"] }
        Returns: Json
      }
      game_state_is_public: { Args: { p_game_type: string }; Returns: boolean }
      is_game_player: {
        Args: { p_game_id: string; p_user_id: number }
        Returns: boolean
      }
      join_game: {
        Args: {
          p_display_name: string
          p_expected_version: number
          p_game_id: string
          p_state: Json
          p_state_public?: boolean
          p_status?: string
          p_telegram_user_id: number
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      mark_rendered: {
        Args: { p_game_id: string; p_version: number }
        Returns: undefined
      }
      notice_deleted: {
        Args: { p_game_id: string; p_message_id: number }
        Returns: undefined
      }
      notice_sent: {
        Args: {
          p_game_id: string
          p_message_id: number
          p_seats: number[]
          p_version: number
        }
        Returns: undefined
      }
      ready_game: {
        Args: { p_game_id: string; p_running_seat?: number; p_seat: number }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reschedule_notice: {
        Args: {
          p_failed?: boolean
          p_game_id: string
          p_seconds: number
          p_version: number
        }
        Returns: undefined
      }
      save_competitive_game: {
        Args: {
          p_clock_delay_ms?: number
          p_expected_version: number
          p_game_id: string
          p_mover: number
          p_moves: Json
          p_result: string
          p_round: number
          p_running_seat: number
          p_state: Json
          p_state_public: boolean
          p_status: string
          p_winner_seat: number
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_game: {
        Args: {
          p_clock_delay_ms?: number
          p_expected_version: number
          p_game_id: string
          p_mover?: number
          p_moves?: Json
          p_result?: string
          p_round: number
          p_running_seat?: number
          p_state: Json
          p_state_public?: boolean
          p_status: string
          p_winner_seat?: number
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_time_control: {
        Args: {
          p_expected_version: number
          p_game_id: string
          p_time_control?: Json
          p_user_id: number
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      start_vs_bot: {
        Args: {
          p_bot_level: string
          p_bot_name: string
          p_expected_version: number
          p_game_id: string
          p_state: Json
          p_state_public?: boolean
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      timeout_competitive_game: {
        Args: {
          p_clock_delay_ms?: number
          p_expected_version: number
          p_game_id: string
          p_result?: string
          p_running_seat?: number
          p_seat: number
          p_state: Json
          p_state_public?: boolean
          p_status: string
          p_winner_seat?: number
        }
        Returns: {
          bot_id: string
          bot_level: string | null
          chat_id: number | null
          chat_instance: string | null
          clock_ms_0: number | null
          clock_ms_1: number | null
          clock_pause: string | null
          clock_seat: number | null
          clock_since: string | null
          created_at: string
          created_by: number
          end_reason: string | null
          game_type: string
          id: string
          inline_message_id: string | null
          lobby_deadline: string | null
          lobby_ready: number[] | null
          message_id: number | null
          message_thread_id: number | null
          mode: string | null
          rendered_version: number | null
          result: string | null
          round: number
          state: Json
          state_public: boolean
          status: string
          time_control: Json | null
          updated_at: string
          version: number
          winner_seat: number | null
        }
        SetofOptions: {
          from: "*"
          to: "games"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      touch_presence: {
        Args: { p_game_id: string; p_telegram_user_id: number }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

