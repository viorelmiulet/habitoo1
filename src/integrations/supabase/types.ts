export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      account_deletion_jobs: {
        Row: {
          created_at: string
          created_by: string
          delete_target: boolean
          done: number
          errors: NonNullable<Json>
          failed: number
          finished_at: string | null
          id: string
          kind: string
          locked_until: string | null
          mode: string
          next_attempt_at: string | null
          phase: string
          reassign_to_user_id: string | null
          report: NonNullable<Json>
          started_at: string | null
          status: string
          target_id: string
          target_label: string | null
          total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          delete_target?: boolean
          done?: number
          errors?: NonNullable<Json>
          failed?: number
          finished_at?: string | null
          id?: string
          kind: string
          locked_until?: string | null
          mode: string
          next_attempt_at?: string | null
          phase?: string
          reassign_to_user_id?: string | null
          report?: NonNullable<Json>
          started_at?: string | null
          status?: string
          target_id: string
          target_label?: string | null
          total?: number
        }
        Update: {
          created_at?: string
          created_by?: string
          delete_target?: boolean
          done?: number
          errors?: NonNullable<Json>
          failed?: number
          finished_at?: string | null
          id?: string
          kind?: string
          locked_until?: string | null
          mode?: string
          next_attempt_at?: string | null
          phase?: string
          reassign_to_user_id?: string | null
          report?: NonNullable<Json>
          started_at?: string | null
          status?: string
          target_id?: string
          target_label?: string | null
          total?: number
        }
        Relationships: []
      }
      account_deletion_requests: {
        Row: {
          agency_name: string | null
          cancel_note: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          confirm_email_at: string | null
          deadline_at: string
          email: string | null
          execute_after: string
          final_email_at: string | null
          finished_at: string | null
          full_name: string | null
          id: string
          job_id: string | null
          kind: string
          last_error: string | null
          organization_id: string | null
          previous_org_status: string | null
          previous_suspended_reason: string | null
          requested_at: string
          source: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency_name?: string | null
          cancel_note?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          confirm_email_at?: string | null
          deadline_at: string
          email?: string | null
          execute_after: string
          final_email_at?: string | null
          finished_at?: string | null
          full_name?: string | null
          id?: string
          job_id?: string | null
          kind: string
          last_error?: string | null
          organization_id?: string | null
          previous_org_status?: string | null
          previous_suspended_reason?: string | null
          requested_at?: string
          source?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          agency_name?: string | null
          cancel_note?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          confirm_email_at?: string | null
          deadline_at?: string
          email?: string | null
          execute_after?: string
          final_email_at?: string | null
          finished_at?: string | null
          full_name?: string | null
          id?: string
          job_id?: string | null
          kind?: string
          last_error?: string | null
          organization_id?: string | null
          previous_org_status?: string | null
          previous_suspended_reason?: string | null
          requested_at?: string
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      acp_ai_insights: {
        Row: {
          analysis_id: string
          analysis_version: number
          created_at: string
          created_by: string | null
          error_reason: string | null
          fallback_used: boolean
          id: string
          input_summary: NonNullable<Json>
          insight: Json | null
          model: string | null
          organization_id: string
          prompt_version: string
          provider: string | null
          root_analysis_id: string | null
          schema_version: string
          snapshot_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          analysis_version?: number
          created_at?: string
          created_by?: string | null
          error_reason?: string | null
          fallback_used?: boolean
          id?: string
          input_summary?: NonNullable<Json>
          insight?: Json | null
          model?: string | null
          organization_id: string
          prompt_version?: string
          provider?: string | null
          root_analysis_id?: string | null
          schema_version?: string
          snapshot_at?: string | null
          status?: string
        }
        Update: {
          analysis_id?: string
          analysis_version?: number
          created_at?: string
          created_by?: string | null
          error_reason?: string | null
          fallback_used?: boolean
          id?: string
          input_summary?: NonNullable<Json>
          insight?: Json | null
          model?: string | null
          organization_id?: string
          prompt_version?: string
          provider?: string | null
          root_analysis_id?: string | null
          schema_version?: string
          snapshot_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "acp_ai_insights_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "acp_analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acp_ai_insights_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      acp_analyses: {
        Row: {
          ai_generated_at: string | null
          ai_model: string | null
          ai_summary: string | null
          analysis_data: NonNullable<Json>
          average_price_per_sqm: number | null
          comparables_count: number
          comparables_used: number
          confidence_score: number | null
          created_at: string
          created_by: string | null
          engine_version: number
          error_message: string | null
          estimated_max: number | null
          estimated_min: number | null
          estimated_value: number | null
          history: NonNullable<Json>
          id: string
          last_run_at: string | null
          median_price_per_sqm: number | null
          organization_id: string
          parent_analysis_id: string | null
          price_average: number | null
          price_max: number | null
          price_median: number | null
          price_min: number | null
          price_p25: number | null
          price_p75: number | null
          property_id: string | null
          recommended_listing_price: number | null
          root_analysis_id: string | null
          snapshot_at: string | null
          sources: NonNullable<Json>
          status: string
          target_data: NonNullable<Json>
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          ai_generated_at?: string | null
          ai_model?: string | null
          ai_summary?: string | null
          analysis_data?: NonNullable<Json>
          average_price_per_sqm?: number | null
          comparables_count?: number
          comparables_used?: number
          confidence_score?: number | null
          created_at?: string
          created_by?: string | null
          engine_version?: number
          error_message?: string | null
          estimated_max?: number | null
          estimated_min?: number | null
          estimated_value?: number | null
          history?: NonNullable<Json>
          id?: string
          last_run_at?: string | null
          median_price_per_sqm?: number | null
          organization_id: string
          parent_analysis_id?: string | null
          price_average?: number | null
          price_max?: number | null
          price_median?: number | null
          price_min?: number | null
          price_p25?: number | null
          price_p75?: number | null
          property_id?: string | null
          recommended_listing_price?: number | null
          root_analysis_id?: string | null
          snapshot_at?: string | null
          sources?: NonNullable<Json>
          status?: string
          target_data?: NonNullable<Json>
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          ai_generated_at?: string | null
          ai_model?: string | null
          ai_summary?: string | null
          analysis_data?: NonNullable<Json>
          average_price_per_sqm?: number | null
          comparables_count?: number
          comparables_used?: number
          confidence_score?: number | null
          created_at?: string
          created_by?: string | null
          engine_version?: number
          error_message?: string | null
          estimated_max?: number | null
          estimated_min?: number | null
          estimated_value?: number | null
          history?: NonNullable<Json>
          id?: string
          last_run_at?: string | null
          median_price_per_sqm?: number | null
          organization_id?: string
          parent_analysis_id?: string | null
          price_average?: number | null
          price_max?: number | null
          price_median?: number | null
          price_min?: number | null
          price_p25?: number | null
          price_p75?: number | null
          property_id?: string | null
          recommended_listing_price?: number | null
          root_analysis_id?: string | null
          snapshot_at?: string | null
          sources?: NonNullable<Json>
          status?: string
          target_data?: NonNullable<Json>
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "acp_analyses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acp_analyses_parent_analysis_id_fkey"
            columns: ["parent_analysis_id"]
            isOneToOne: false
            referencedRelation: "acp_analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acp_analyses_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acp_analyses_root_analysis_id_fkey"
            columns: ["root_analysis_id"]
            isOneToOne: false
            referencedRelation: "acp_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      acp_analysis_sources: {
        Row: {
          analysis_id: string
          created_at: string
          enabled: boolean
          id: string
          items_excluded: number
          items_found: number
          items_used: number
          outcome: string | null
          outcome_detail: string | null
          source_name: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          created_at?: string
          enabled?: boolean
          id?: string
          items_excluded?: number
          items_found?: number
          items_used?: number
          outcome?: string | null
          outcome_detail?: string | null
          source_name: string
          source_type: string
        }
        Update: {
          analysis_id?: string
          created_at?: string
          enabled?: boolean
          id?: string
          items_excluded?: number
          items_found?: number
          items_used?: number
          outcome?: string | null
          outcome_detail?: string | null
          source_name?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "acp_analysis_sources_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "acp_analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      acp_calibrations: {
        Row: {
          algorithm_version: string
          applied: boolean
          bias_percent: number | null
          confidence: number
          created_at: string
          created_by: string | null
          factor: number
          id: string
          is_active: boolean
          median_absolute_deviation: number | null
          median_ratio: number | null
          metrics: NonNullable<Json>
          min_sample_size: number
          notes: NonNullable<Json>
          observations_received: number
          organization_id: string
          sample_size: number
          segments: NonNullable<Json>
          status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          algorithm_version?: string
          applied?: boolean
          bias_percent?: number | null
          confidence?: number
          created_at?: string
          created_by?: string | null
          factor?: number
          id?: string
          is_active?: boolean
          median_absolute_deviation?: number | null
          median_ratio?: number | null
          metrics?: NonNullable<Json>
          min_sample_size?: number
          notes?: NonNullable<Json>
          observations_received?: number
          organization_id: string
          sample_size?: number
          segments?: NonNullable<Json>
          status?: string
          version: number
        }
        Update: {
          algorithm_version?: string
          applied?: boolean
          bias_percent?: number | null
          confidence?: number
          created_at?: string
          created_by?: string | null
          factor?: number
          id?: string
          is_active?: boolean
          median_absolute_deviation?: number | null
          median_ratio?: number | null
          metrics?: NonNullable<Json>
          min_sample_size?: number
          notes?: NonNullable<Json>
          observations_received?: number
          organization_id?: string
          sample_size?: number
          segments?: NonNullable<Json>
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "acp_calibrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      acp_comparables: {
        Row: {
          adjusted_price: number | null
          adjusted_price_per_sqm: number | null
          adjustment_amount: number | null
          adjustment_percent: number | null
          adjustments: NonNullable<Json>
          analysis_id: string
          area_score: number | null
          component_scores: NonNullable<Json>
          condition_score: number | null
          created_at: string
          distance_score: number | null
          features_score: number | null
          floor_score: number | null
          id: string
          image_path: string | null
          is_outlier: boolean
          is_selected: boolean
          location_score: number | null
          manual_override: string | null
          market_listing_id: string | null
          other_score: number | null
          outlier_reason: string | null
          rooms_score: number | null
          selection_reason: string | null
          similarity_score: number | null
          snapshot: NonNullable<Json>
          source_name: string | null
          source_property_id: string | null
          source_type: string
          tier: string | null
          year_score: number | null
        }
        ComputedFields: never
        Insert: {
          adjusted_price?: number | null
          adjusted_price_per_sqm?: number | null
          adjustment_amount?: number | null
          adjustment_percent?: number | null
          adjustments?: NonNullable<Json>
          analysis_id: string
          area_score?: number | null
          component_scores?: NonNullable<Json>
          condition_score?: number | null
          created_at?: string
          distance_score?: number | null
          features_score?: number | null
          floor_score?: number | null
          id?: string
          image_path?: string | null
          is_outlier?: boolean
          is_selected?: boolean
          location_score?: number | null
          manual_override?: string | null
          market_listing_id?: string | null
          other_score?: number | null
          outlier_reason?: string | null
          rooms_score?: number | null
          selection_reason?: string | null
          similarity_score?: number | null
          snapshot?: NonNullable<Json>
          source_name?: string | null
          source_property_id?: string | null
          source_type?: string
          tier?: string | null
          year_score?: number | null
        }
        Update: {
          adjusted_price?: number | null
          adjusted_price_per_sqm?: number | null
          adjustment_amount?: number | null
          adjustment_percent?: number | null
          adjustments?: NonNullable<Json>
          analysis_id?: string
          area_score?: number | null
          component_scores?: NonNullable<Json>
          condition_score?: number | null
          created_at?: string
          distance_score?: number | null
          features_score?: number | null
          floor_score?: number | null
          id?: string
          image_path?: string | null
          is_outlier?: boolean
          is_selected?: boolean
          location_score?: number | null
          manual_override?: string | null
          market_listing_id?: string | null
          other_score?: number | null
          outlier_reason?: string | null
          rooms_score?: number | null
          selection_reason?: string | null
          similarity_score?: number | null
          snapshot?: NonNullable<Json>
          source_name?: string | null
          source_property_id?: string | null
          source_type?: string
          tier?: string | null
          year_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "acp_comparables_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "acp_analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acp_comparables_market_listing_id_fkey"
            columns: ["market_listing_id"]
            isOneToOne: false
            referencedRelation: "market_listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acp_comparables_source_property_id_fkey"
            columns: ["source_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      acp_enrich_state: {
        Row: {
          id: string
          lease_owner: string | null
          lease_until: string | null
          paused_at: string | null
          paused_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          id: string
          lease_owner?: string | null
          lease_until?: string | null
          paused_at?: string | null
          paused_reason?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          lease_owner?: string | null
          lease_until?: string | null
          paused_at?: string | null
          paused_reason?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      acp_reports: {
        Row: {
          analysis_id: string
          analysis_version: number | null
          created_at: string
          error_message: string | null
          file_size_bytes: number | null
          generated_at: string | null
          generated_by: string | null
          id: string
          organization_id: string | null
          pdf_path: string | null
          report_data: NonNullable<Json>
          root_analysis_id: string | null
          snapshot_at: string | null
          status: string
          title: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          analysis_id: string
          analysis_version?: number | null
          created_at?: string
          error_message?: string | null
          file_size_bytes?: number | null
          generated_at?: string | null
          generated_by?: string | null
          id?: string
          organization_id?: string | null
          pdf_path?: string | null
          report_data?: NonNullable<Json>
          root_analysis_id?: string | null
          snapshot_at?: string | null
          status?: string
          title?: string | null
          version?: number
        }
        Update: {
          analysis_id?: string
          analysis_version?: number | null
          created_at?: string
          error_message?: string | null
          file_size_bytes?: number | null
          generated_at?: string | null
          generated_by?: string | null
          id?: string
          organization_id?: string | null
          pdf_path?: string | null
          report_data?: NonNullable<Json>
          root_analysis_id?: string | null
          snapshot_at?: string | null
          status?: string
          title?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "acp_reports_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "acp_analyses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acp_reports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      active_match_alerts: {
        Row: {
          agent_id: string | null
          contact_id: string | null
          created_at: string
          draft: string | null
          draft_is_ai: boolean
          id: string
          misses: NonNullable<Json>
          notified_at: string | null
          organization_id: string
          price_drop_notified_at: string | null
          property_id: string
          reasons: NonNullable<Json>
          request_id: string
          score: number
          sent_at: string | null
          status: string
          trigger: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          contact_id?: string | null
          created_at?: string
          draft?: string | null
          draft_is_ai?: boolean
          id?: string
          misses?: NonNullable<Json>
          notified_at?: string | null
          organization_id: string
          price_drop_notified_at?: string | null
          property_id: string
          reasons?: NonNullable<Json>
          request_id: string
          score: number
          sent_at?: string | null
          status?: string
          trigger: string
          updated_at?: string
        }
        Update: {
          agent_id?: string | null
          contact_id?: string | null
          created_at?: string
          draft?: string | null
          draft_is_ai?: boolean
          id?: string
          misses?: NonNullable<Json>
          notified_at?: string | null
          organization_id?: string
          price_drop_notified_at?: string | null
          property_id?: string
          reasons?: NonNullable<Json>
          request_id?: string
          score?: number
          sent_at?: string | null
          status?: string
          trigger?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "active_match_alerts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "active_match_alerts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "active_match_alerts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "active_match_alerts_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      active_match_queue: {
        Row: {
          attempts: number
          created_at: string
          id: string
          locked_until: string | null
          organization_id: string
          property_id: string | null
          request_id: string | null
          status: string
          trigger: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          locked_until?: string | null
          organization_id: string
          property_id?: string | null
          request_id?: string | null
          status?: string
          trigger: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          locked_until?: string | null
          organization_id?: string
          property_id?: string | null
          request_id?: string | null
          status?: string
          trigger?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "active_match_queue_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "active_match_queue_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "active_match_queue_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      active_match_settings: {
        Row: {
          min_score: number
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          min_score?: number
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          min_score?: number
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "active_match_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      activities: {
        Row: {
          assigned_to: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          done: boolean
          duration_minutes: number
          ends_at: string | null
          id: string
          kind: Database["public"]["Enums"]["activity_kind"]
          lead_id: string | null
          organization_id: string
          property_id: string | null
          request_id: string | null
          starts_at: string
          status: Database["public"]["Enums"]["activity_status"]
          title: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          done?: boolean
          duration_minutes?: number
          ends_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["activity_kind"]
          lead_id?: string | null
          organization_id: string
          property_id?: string | null
          request_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["activity_status"]
          title: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          assigned_to?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          done?: boolean
          duration_minutes?: number
          ends_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["activity_kind"]
          lead_id?: string | null
          organization_id?: string
          property_id?: string | null
          request_id?: string | null
          starts_at?: string
          status?: Database["public"]["Enums"]["activity_status"]
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_announcement_events: {
        Row: {
          announcement_id: string
          created_at: string
          event_key: string
          id: string
          kind: string
          occurred_at: string
          recipient_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          created_at?: string
          event_key: string
          id?: string
          kind: string
          occurred_at: string
          recipient_id: string
        }
        Update: {
          announcement_id?: string
          created_at?: string
          event_key?: string
          id?: string
          kind?: string
          occurred_at?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_announcement_events_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "agency_announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_announcement_events_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "agency_announcement_recipients"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_announcement_recipients: {
        Row: {
          announcement_id: string
          attempts: number
          bounced_at: string | null
          channel: string | null
          claimed_at: string | null
          click_code: string | null
          clicked_at: string | null
          complained_at: string | null
          created_at: string
          delivered_at: string | null
          email: string
          error: string | null
          id: string
          organization_id: string
          provider_message_id: string | null
          retryable: boolean
          sent_at: string | null
          status: string
          unsubscribed_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          attempts?: number
          bounced_at?: string | null
          channel?: string | null
          claimed_at?: string | null
          click_code?: string | null
          clicked_at?: string | null
          complained_at?: string | null
          created_at?: string
          delivered_at?: string | null
          email: string
          error?: string | null
          id?: string
          organization_id: string
          provider_message_id?: string | null
          retryable?: boolean
          sent_at?: string | null
          status?: string
          unsubscribed_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          attempts?: number
          bounced_at?: string | null
          channel?: string | null
          claimed_at?: string | null
          click_code?: string | null
          clicked_at?: string | null
          complained_at?: string | null
          created_at?: string
          delivered_at?: string | null
          email?: string
          error?: string | null
          id?: string
          organization_id?: string
          provider_message_id?: string | null
          retryable?: boolean
          sent_at?: string | null
          status?: string
          unsubscribed_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_announcement_recipients_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "agency_announcements"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_announcement_subscriptions: {
        Row: {
          news_unsubscribed_at: string | null
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          news_unsubscribed_at?: string | null
          token?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          news_unsubscribed_at?: string | null
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      agency_announcements: {
        Row: {
          audience: string
          body: string
          button_label: string | null
          button_url: string | null
          category: string
          cover_alt: string | null
          cover_path: string | null
          created_at: string
          created_by: string | null
          finished_at: string | null
          id: string
          in_app: boolean
          materials: NonNullable<Json>
          organization_ids: string[] | null
          scheduled_at: string | null
          sections: NonNullable<Json>
          send_hold: string | null
          send_hold_until: string | null
          started_at: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          body?: string
          button_label?: string | null
          button_url?: string | null
          category: string
          cover_alt?: string | null
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          id?: string
          in_app?: boolean
          materials?: NonNullable<Json>
          organization_ids?: string[] | null
          scheduled_at?: string | null
          sections?: NonNullable<Json>
          send_hold?: string | null
          send_hold_until?: string | null
          started_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Update: {
          audience?: string
          body?: string
          button_label?: string | null
          button_url?: string | null
          category?: string
          cover_alt?: string | null
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          finished_at?: string | null
          id?: string
          in_app?: boolean
          materials?: NonNullable<Json>
          organization_ids?: string[] | null
          scheduled_at?: string | null
          sections?: NonNullable<Json>
          send_hold?: string | null
          send_hold_until?: string | null
          started_at?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: []
      }
      agency_registration_requests: {
        Row: {
          agency_name: string
          anaf_inactive_since: string | null
          anaf_status: string | null
          anaf_verified_at: string | null
          created_at: string
          cui: string
          email: string | null
          full_name: string
          id: string
          legal_name: string
          organization_id: string | null
          phone: string | null
          rejection_reason: string | null
          requested_plan: string
          requested_term: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          trade_registry_number: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agency_name: string
          anaf_inactive_since?: string | null
          anaf_status?: string | null
          anaf_verified_at?: string | null
          created_at?: string
          cui: string
          email?: string | null
          full_name: string
          id?: string
          legal_name: string
          organization_id?: string | null
          phone?: string | null
          rejection_reason?: string | null
          requested_plan?: string
          requested_term?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          trade_registry_number: string
          updated_at?: string
          user_id: string
        }
        Update: {
          agency_name?: string
          anaf_inactive_since?: string | null
          anaf_status?: string | null
          anaf_verified_at?: string | null
          created_at?: string
          cui?: string
          email?: string | null
          full_name?: string
          id?: string
          legal_name?: string
          organization_id?: string | null
          phone?: string | null
          rejection_reason?: string | null
          requested_plan?: string
          requested_term?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          trade_registry_number?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_registration_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_site_portals: {
        Row: {
          active: boolean
          created_at: string
          display_name: string
          first_activated_at: string | null
          organization_id: string
          site_url: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_name: string
          first_activated_at?: string | null
          organization_id: string
          site_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          display_name?: string
          first_activated_at?: string | null
          organization_id?: string
          site_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agency_site_portals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_development_permissions: {
        Row: {
          allowed_portals: string[]
          can_create: boolean
          organization_id: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_portals?: string[]
          can_create?: boolean
          organization_id: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          allowed_portals?: string[]
          can_create?: boolean
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_development_permissions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_portal_preferences: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          portal_key: string
          selected: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          portal_key: string
          selected?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          portal_key?: string
          selected?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_portal_preferences_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_consents: {
        Row: {
          accepted_at: string | null
          source: string
          updated_at: string
          user_id: string
          version: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          source?: string
          updated_at?: string
          user_id: string
          version: string
          withdrawn_at?: string | null
        }
        Update: {
          accepted_at?: string | null
          source?: string
          updated_at?: string
          user_id?: string
          version?: string
          withdrawn_at?: string | null
        }
        Relationships: []
      }
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_credit_costs: {
        Row: {
          action: string
          credits: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          credits: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          action?: string
          credits?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_credit_ledger: {
        Row: {
          action: string
          created_at: string
          credits: number
          id: string
          month_start: string
          organization_id: string
          ref: string | null
          settled_at: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          credits: number
          id?: string
          month_start: string
          organization_id: string
          ref?: string | null
          settled_at?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          credits?: number
          id?: string
          month_start?: string
          organization_id?: string
          ref?: string | null
          settled_at?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_credit_ledger_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_credit_plans: {
        Row: {
          monthly_credits: number
          plan: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          monthly_credits: number
          plan: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          monthly_credits?: number
          plan?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_media_generations: {
        Row: {
          created_at: string
          created_by: string
          deleted_at: string | null
          error: string | null
          id: string
          kind: string
          model: string
          organization_id: string
          output_url: string | null
          prediction_id: string | null
          prompt: string
          source_url: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          deleted_at?: string | null
          error?: string | null
          id?: string
          kind: string
          model: string
          organization_id: string
          output_url?: string | null
          prediction_id?: string | null
          prompt?: string
          source_url?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          deleted_at?: string | null
          error?: string | null
          id?: string
          kind?: string
          model?: string
          organization_id?: string
          output_url?: string | null
          prediction_id?: string | null
          prompt?: string
          source_url?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_media_generations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          content: string
          context_used: NonNullable<Json>
          conversation_id: string
          created_at: string
          id: string
          input_tokens: number | null
          latency_ms: number | null
          model: string | null
          organization_id: string
          output_tokens: number | null
          provider: string | null
          role: string
          sources: NonNullable<Json>
          tool_calls: NonNullable<Json>
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string
          context_used?: NonNullable<Json>
          conversation_id: string
          created_at?: string
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string | null
          organization_id: string
          output_tokens?: number | null
          provider?: string | null
          role: string
          sources?: NonNullable<Json>
          tool_calls?: NonNullable<Json>
          user_id?: string | null
        }
        Update: {
          content?: string
          context_used?: NonNullable<Json>
          conversation_id?: string
          created_at?: string
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string | null
          organization_id?: string
          output_tokens?: number | null
          provider?: string | null
          role?: string
          sources?: NonNullable<Json>
          tool_calls?: NonNullable<Json>
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_messages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_model_settings: {
        Row: {
          fallback_model: string | null
          fast_model: string | null
          floor_plan_model: string | null
          id: boolean
          image_model: string | null
          muse_model: string | null
          muse_tested_at: string | null
          muse_tested_model: string | null
          standard_model: string | null
          text_provider: string
          updated_at: string
          updated_by: string | null
          video_model: string | null
          voice_model: string | null
        }
        ComputedFields: never
        Insert: {
          fallback_model?: string | null
          fast_model?: string | null
          floor_plan_model?: string | null
          id?: boolean
          image_model?: string | null
          muse_model?: string | null
          muse_tested_at?: string | null
          muse_tested_model?: string | null
          standard_model?: string | null
          text_provider?: string
          updated_at?: string
          updated_by?: string | null
          video_model?: string | null
          voice_model?: string | null
        }
        Update: {
          fallback_model?: string | null
          fast_model?: string | null
          floor_plan_model?: string | null
          id?: boolean
          image_model?: string | null
          muse_model?: string | null
          muse_tested_at?: string | null
          muse_tested_model?: string | null
          standard_model?: string | null
          text_provider?: string
          updated_at?: string
          updated_by?: string | null
          video_model?: string | null
          voice_model?: string | null
        }
        Relationships: []
      }
      ai_provider_health: {
        Row: {
          last_notified_on: string | null
          last_refused_at: string | null
          last_status: number | null
          paused_until: string | null
          provider: string
          refusals: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          last_notified_on?: string | null
          last_refused_at?: string | null
          last_status?: number | null
          paused_until?: string | null
          provider: string
          refusals?: number
          updated_at?: string
        }
        Update: {
          last_notified_on?: string | null
          last_refused_at?: string | null
          last_status?: number | null
          paused_until?: string | null
          provider?: string
          refusals?: number
          updated_at?: string
        }
        Relationships: []
      }
      ai_trace_events: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          id: string
          kind: string
          latency_ms: number | null
          name: string
          organization_id: string
          run_id: string | null
          status: string
          trace_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind: string
          latency_ms?: number | null
          name: string
          organization_id: string
          run_id?: string | null
          status?: string
          trace_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          kind?: string
          latency_ms?: number | null
          name?: string
          organization_id?: string
          run_id?: string | null
          status?: string
          trace_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_trace_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_trace_events_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "ai_workflow_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_events: {
        Row: {
          capability: string
          created_at: string
          extra_info: Json | null
          fallback_used: boolean
          id: string
          input_tokens: number | null
          latency_ms: number
          model: string
          organization_id: string | null
          output_tokens: number | null
          provider: string
          success: boolean
          tokens_unknown: boolean
          tool_calls: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capability?: string
          created_at?: string
          extra_info?: Json | null
          fallback_used?: boolean
          id?: string
          input_tokens?: number | null
          latency_ms?: number
          model: string
          organization_id?: string | null
          output_tokens?: number | null
          provider: string
          success?: boolean
          tokens_unknown?: boolean
          tool_calls?: number
          user_id: string
        }
        Update: {
          capability?: string
          created_at?: string
          extra_info?: Json | null
          fallback_used?: boolean
          id?: string
          input_tokens?: number | null
          latency_ms?: number
          model?: string
          organization_id?: string | null
          output_tokens?: number | null
          provider?: string
          success?: boolean
          tokens_unknown?: boolean
          tool_calls?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_workflow_runs: {
        Row: {
          claimed_at: string | null
          conversation_id: string | null
          created_at: string
          current_step: string
          error_message: string | null
          id: string
          organization_id: string
          pending_approval: Json | null
          result: Json | null
          state: NonNullable<Json>
          status: string
          trace_id: string | null
          updated_at: string
          user_id: string
          workflow: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          current_step?: string
          error_message?: string | null
          id?: string
          organization_id: string
          pending_approval?: Json | null
          result?: Json | null
          state?: NonNullable<Json>
          status?: string
          trace_id?: string | null
          updated_at?: string
          user_id: string
          workflow: string
        }
        Update: {
          claimed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          current_step?: string
          error_message?: string | null
          id?: string
          organization_id?: string
          pending_approval?: Json | null
          result?: Json | null
          state?: NonNullable<Json>
          status?: string
          trace_id?: string | null
          updated_at?: string
          user_id?: string
          workflow?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_workflow_runs_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_workflow_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      apify_runs: {
        Row: {
          apify_dataset_id: string | null
          apify_run_id: string | null
          cost_usd: number | null
          created_at: string
          criteria: NonNullable<Json>
          discard_reasons: NonNullable<Json>
          errors: NonNullable<Json>
          estimated_cost_usd: number | null
          field_mapping_snapshot: NonNullable<Json>
          finished_at: string | null
          first_item: Json | null
          id: string
          input_snapshot: NonNullable<Json>
          items_created: number
          items_discarded: number
          items_merged: number
          items_received: number
          items_unchanged: number
          items_updated: number
          market_import_run_id: string | null
          max_items: number
          prospects_created: number
          prospects_skipped: number
          prospects_updated: number
          source_key: string
          started_at: string
          status: string
          triggered_by: string | null
          usage: Json | null
        }
        ComputedFields: never
        Insert: {
          apify_dataset_id?: string | null
          apify_run_id?: string | null
          cost_usd?: number | null
          created_at?: string
          criteria?: NonNullable<Json>
          discard_reasons?: NonNullable<Json>
          errors?: NonNullable<Json>
          estimated_cost_usd?: number | null
          field_mapping_snapshot?: NonNullable<Json>
          finished_at?: string | null
          first_item?: Json | null
          id?: string
          input_snapshot?: NonNullable<Json>
          items_created?: number
          items_discarded?: number
          items_merged?: number
          items_received?: number
          items_unchanged?: number
          items_updated?: number
          market_import_run_id?: string | null
          max_items?: number
          prospects_created?: number
          prospects_skipped?: number
          prospects_updated?: number
          source_key: string
          started_at?: string
          status?: string
          triggered_by?: string | null
          usage?: Json | null
        }
        Update: {
          apify_dataset_id?: string | null
          apify_run_id?: string | null
          cost_usd?: number | null
          created_at?: string
          criteria?: NonNullable<Json>
          discard_reasons?: NonNullable<Json>
          errors?: NonNullable<Json>
          estimated_cost_usd?: number | null
          field_mapping_snapshot?: NonNullable<Json>
          finished_at?: string | null
          first_item?: Json | null
          id?: string
          input_snapshot?: NonNullable<Json>
          items_created?: number
          items_discarded?: number
          items_merged?: number
          items_received?: number
          items_unchanged?: number
          items_updated?: number
          market_import_run_id?: string | null
          max_items?: number
          prospects_created?: number
          prospects_skipped?: number
          prospects_updated?: number
          source_key?: string
          started_at?: string
          status?: string
          triggered_by?: string | null
          usage?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "apify_runs_market_import_run_id_fkey"
            columns: ["market_import_run_id"]
            isOneToOne: false
            referencedRelation: "market_import_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "apify_runs_source_key_fkey"
            columns: ["source_key"]
            isOneToOne: false
            referencedRelation: "apify_sources"
            referencedColumns: ["key"]
          },
        ]
      }
      apify_sources: {
        Row: {
          actor_id: string
          cost_note: string | null
          created_at: string
          enabled: boolean
          field_mapping: NonNullable<Json>
          input: NonNullable<Json>
          key: string
          label: string
          last_run_id: string | null
          max_items: number
          notes: string | null
          prospect_organization_id: string | null
          spend_total_usd: number
          target: string
          targets: string[]
          unit_cost_usd: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          cost_note?: string | null
          created_at?: string
          enabled?: boolean
          field_mapping?: NonNullable<Json>
          input?: NonNullable<Json>
          key: string
          label: string
          last_run_id?: string | null
          max_items?: number
          notes?: string | null
          prospect_organization_id?: string | null
          spend_total_usd?: number
          target?: string
          targets?: string[]
          unit_cost_usd?: number | null
          updated_at?: string
        }
        Update: {
          actor_id?: string
          cost_note?: string | null
          created_at?: string
          enabled?: boolean
          field_mapping?: NonNullable<Json>
          input?: NonNullable<Json>
          key?: string
          label?: string
          last_run_id?: string | null
          max_items?: number
          notes?: string | null
          prospect_organization_id?: string | null
          spend_total_usd?: number
          target?: string
          targets?: string[]
          unit_cost_usd?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "apify_sources_last_run_fk"
            columns: ["last_run_id"]
            isOneToOne: false
            referencedRelation: "apify_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "apify_sources_prospect_organization_id_fkey"
            columns: ["prospect_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      app_user_connections: {
        Row: {
          connection_key_ciphertext: string
          connector_id: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_key_ciphertext: string
          connector_id: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connection_key_ciphertext?: string
          connector_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      argus_connections: {
        Row: {
          api_key_enc: string
          api_key_last4: string
          connected_by: string | null
          created_at: string
          organization_id: string
          token_enc: string | null
          token_obtained_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key_enc: string
          api_key_last4: string
          connected_by?: string | null
          created_at?: string
          organization_id: string
          token_enc?: string | null
          token_obtained_at?: string | null
          updated_at?: string
        }
        Update: {
          api_key_enc?: string
          api_key_last4?: string
          connected_by?: string | null
          created_at?: string
          organization_id?: string
          token_enc?: string | null
          token_obtained_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "argus_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          created_by: string | null
          entity: string | null
          entity_id: string | null
          id: string
          ip: string | null
          new_values: Json | null
          old_values: Json | null
          organization_id: string | null
          updated_at: string
          updated_by: string | null
          user_agent: string | null
          workspace: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          created_by?: string | null
          entity?: string | null
          entity_id?: string | null
          id?: string
          ip?: string | null
          new_values?: Json | null
          old_values?: Json | null
          organization_id?: string | null
          updated_at?: string
          updated_by?: string | null
          user_agent?: string | null
          workspace?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          created_by?: string | null
          entity?: string | null
          entity_id?: string | null
          id?: string
          ip?: string | null
          new_values?: Json | null
          old_values?: Json | null
          organization_id?: string | null
          updated_at?: string
          updated_by?: string | null
          user_agent?: string | null
          workspace?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      blog_posts: {
        Row: {
          author_name: string
          category: string
          content: string
          cover_image_url: string | null
          created_at: string
          excerpt: string
          faq: NonNullable<Json>
          id: string
          published_at: string | null
          reading_minutes: number
          seo_description: string | null
          seo_title: string | null
          slug: string
          status: string
          summary_points: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_name?: string
          category?: string
          content?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string
          faq?: NonNullable<Json>
          id?: string
          published_at?: string | null
          reading_minutes?: number
          seo_description?: string | null
          seo_title?: string | null
          slug: string
          status?: string
          summary_points?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          author_name?: string
          category?: string
          content?: string
          cover_image_url?: string | null
          created_at?: string
          excerpt?: string
          faq?: NonNullable<Json>
          id?: string
          published_at?: string | null
          reading_minutes?: number
          seo_description?: string | null
          seo_title?: string | null
          slug?: string
          status?: string
          summary_points?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      chat_conversations: {
        Row: {
          created_at: string
          id: string
          last_message_at: string | null
          user_a: string
          user_b: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_message_at?: string | null
          user_a: string
          user_b: string
        }
        Update: {
          created_at?: string
          id?: string
          last_message_at?: string | null
          user_a?: string
          user_b?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          emailed_at: string | null
          id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          sender_id: string
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_participants: {
        Row: {
          blocked_at: string | null
          conversation_id: string
          last_email_at: string | null
          last_read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string | null
          conversation_id: string
          last_email_at?: string | null
          last_read_at?: string
          user_id: string
        }
        Update: {
          blocked_at?: string | null
          conversation_id?: string
          last_email_at?: string | null
          last_read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_presence: {
        Row: {
          last_seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          last_seen_at?: string
          user_id: string
        }
        Update: {
          last_seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      collaboration_blocks: {
        Row: {
          blocked_organization_id: string
          blocker_organization_id: string
          created_at: string
          created_by: string
          id: string
          proposal_id: string | null
          removed_at: string | null
          removed_by: string | null
        }
        ComputedFields: never
        Insert: {
          blocked_organization_id: string
          blocker_organization_id: string
          created_at?: string
          created_by: string
          id?: string
          proposal_id?: string | null
          removed_at?: string | null
          removed_by?: string | null
        }
        Update: {
          blocked_organization_id?: string
          blocker_organization_id?: string
          created_at?: string
          created_by?: string
          id?: string
          proposal_id?: string | null
          removed_at?: string | null
          removed_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collaboration_blocks_blocked_organization_id_fkey"
            columns: ["blocked_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_blocks_blocker_organization_id_fkey"
            columns: ["blocker_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_blocks_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "collaboration_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      collaboration_import_images: {
        Row: {
          alt: string | null
          attempts: number
          created_at: string
          height: number | null
          id: string
          import_id: string
          inserted_at: string | null
          is_floor_plan: boolean
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          organization_id: string
          position: number
          property_id: string
          source_path: string
          status: string
          target_path: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt?: string | null
          attempts?: number
          created_at?: string
          height?: number | null
          id?: string
          import_id: string
          inserted_at?: string | null
          is_floor_plan?: boolean
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          organization_id: string
          position: number
          property_id: string
          source_path: string
          status?: string
          target_path: string
          width?: number | null
        }
        Update: {
          alt?: string | null
          attempts?: number
          created_at?: string
          height?: number | null
          id?: string
          import_id?: string
          inserted_at?: string | null
          is_floor_plan?: boolean
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          organization_id?: string
          position?: number
          property_id?: string
          source_path?: string
          status?: string
          target_path?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "collaboration_import_images_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "collaboration_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_import_images_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_import_images_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      collaboration_imports: {
        Row: {
          commission_percent: number | null
          id: string
          imported_at: string
          imported_by: string
          organization_id: string
          property_id: string
          source_agency_name: string | null
          source_organization_id: string | null
          source_property_id: string | null
          source_reference: string | null
          terms: string | null
        }
        ComputedFields: never
        Insert: {
          commission_percent?: number | null
          id?: string
          imported_at?: string
          imported_by: string
          organization_id: string
          property_id: string
          source_agency_name?: string | null
          source_organization_id?: string | null
          source_property_id?: string | null
          source_reference?: string | null
          terms?: string | null
        }
        Update: {
          commission_percent?: number | null
          id?: string
          imported_at?: string
          imported_by?: string
          organization_id?: string
          property_id?: string
          source_agency_name?: string | null
          source_organization_id?: string | null
          source_property_id?: string | null
          source_reference?: string | null
          terms?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collaboration_imports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_imports_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_imports_source_organization_id_fkey"
            columns: ["source_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_imports_source_property_id_fkey"
            columns: ["source_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      collaboration_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          proposal_id: string
          sender_id: string
          sender_organization_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          proposal_id: string
          sender_id: string
          sender_organization_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          proposal_id?: string
          sender_id?: string
          sender_organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaboration_messages_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "collaboration_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_messages_sender_organization_id_fkey"
            columns: ["sender_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      collaboration_offer_index: {
        Row: {
          base_key: string
          family_id: string
          group_key: string
          hidden: boolean | null
          is_original: boolean
          listed_at: string
          organization_id: string
          price_key: string | null
          property_id: string
          refreshed_at: string
          representative_id: string
        }
        ComputedFields: never
        Insert: {
          base_key: string
          family_id: string
          group_key: string
          hidden?: never
          is_original: boolean
          listed_at: string
          organization_id: string
          price_key?: string | null
          property_id: string
          refreshed_at?: string
          representative_id: string
        }
        Update: {
          base_key?: string
          family_id?: string
          group_key?: string
          hidden?: never
          is_original?: boolean
          listed_at?: string
          organization_id?: string
          price_key?: string | null
          property_id?: string
          refreshed_at?: string
          representative_id?: string
        }
        Relationships: []
      }
      collaboration_proposals: {
        Row: {
          client_label: string
          contact_id: string | null
          created_at: string
          id: string
          lead_id: string | null
          message: string | null
          owner_organization_id: string
          property_id: string
          requester_organization_id: string
          requester_user_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_label: string
          contact_id?: string | null
          created_at?: string
          id?: string
          lead_id?: string | null
          message?: string | null
          owner_organization_id: string
          property_id: string
          requester_organization_id: string
          requester_user_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          client_label?: string
          contact_id?: string | null
          created_at?: string
          id?: string
          lead_id?: string | null
          message?: string | null
          owner_organization_id?: string
          property_id?: string
          requester_organization_id?: string
          requester_user_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaboration_proposals_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_proposals_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_proposals_owner_organization_id_fkey"
            columns: ["owner_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_proposals_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaboration_proposals_requester_organization_id_fkey"
            columns: ["requester_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      collaborator_offer_deliveries: {
        Row: {
          activity_id: string | null
          agent_id: string
          channel: string
          id: string
          link_id: string
          organization_id: string
          property_id: string
          recipient: string
          recipient_agent_id: string | null
          recipient_name: string
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          agent_id: string
          channel: string
          id: string
          link_id: string
          organization_id: string
          property_id: string
          recipient: string
          recipient_agent_id?: string | null
          recipient_name: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          activity_id?: string | null
          agent_id?: string
          channel?: string
          id?: string
          link_id?: string
          organization_id?: string
          property_id?: string
          recipient?: string
          recipient_agent_id?: string | null
          recipient_name?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "collaborator_offer_deliveries_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_offer_deliveries_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_offer_deliveries_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "neutral_offer_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_offer_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_offer_deliveries_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collaborator_offer_deliveries_recipient_agent_id_fkey"
            columns: ["recipient_agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      collector_items: {
        Row: {
          etag: string | null
          first_seen_at: string
          id: string
          last_modified: string | null
          last_seen_at: string
          listing_hash: string
          normalized: NonNullable<Json>
          raw: NonNullable<Json>
          seller_fingerprint: string | null
          source: string
          source_item_id: string | null
          status: string
          url: string
        }
        ComputedFields: never
        Insert: {
          etag?: string | null
          first_seen_at?: string
          id?: string
          last_modified?: string | null
          last_seen_at?: string
          listing_hash: string
          normalized?: NonNullable<Json>
          raw?: NonNullable<Json>
          seller_fingerprint?: string | null
          source: string
          source_item_id?: string | null
          status?: string
          url: string
        }
        Update: {
          etag?: string | null
          first_seen_at?: string
          id?: string
          last_modified?: string | null
          last_seen_at?: string
          listing_hash?: string
          normalized?: NonNullable<Json>
          raw?: NonNullable<Json>
          seller_fingerprint?: string | null
          source?: string
          source_item_id?: string | null
          status?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "collector_items_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "collector_sources"
            referencedColumns: ["key"]
          },
        ]
      }
      collector_runs: {
        Row: {
          errors: NonNullable<Json>
          finished_at: string | null
          id: string
          items_found: number
          items_new: number
          items_updated: number
          pages_fetched: number
          source: string
          started_at: string
          started_by: string | null
          status: string
          stop_reason: string | null
        }
        ComputedFields: never
        Insert: {
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          items_found?: number
          items_new?: number
          items_updated?: number
          pages_fetched?: number
          source: string
          started_at?: string
          started_by?: string | null
          status?: string
          stop_reason?: string | null
        }
        Update: {
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          items_found?: number
          items_new?: number
          items_updated?: number
          pages_fetched?: number
          source?: string
          started_at?: string
          started_by?: string | null
          status?: string
          stop_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "collector_runs_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "collector_sources"
            referencedColumns: ["key"]
          },
        ]
      }
      collector_seller_fingerprints: {
        Row: {
          fingerprint: string
          first_seen_at: string
          inferred_type: string
          items_count: number
          last_seen_at: string
          signals: NonNullable<Json>
          source: string
        }
        ComputedFields: never
        Insert: {
          fingerprint: string
          first_seen_at?: string
          inferred_type?: string
          items_count?: number
          last_seen_at?: string
          signals?: NonNullable<Json>
          source: string
        }
        Update: {
          fingerprint?: string
          first_seen_at?: string
          inferred_type?: string
          items_count?: number
          last_seen_at?: string
          signals?: NonNullable<Json>
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "collector_seller_fingerprints_source_fkey"
            columns: ["source"]
            isOneToOne: false
            referencedRelation: "collector_sources"
            referencedColumns: ["key"]
          },
        ]
      }
      collector_sources: {
        Row: {
          base_url: string
          config: NonNullable<Json>
          crawl_delay_ms: number
          created_at: string
          enabled: boolean
          id: string
          key: string
          label: string
          last_run_id: string | null
          locked_until: string | null
          max_pages_per_run: number
          notes: string | null
          robots_body: string | null
          robots_checked_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_url: string
          config?: NonNullable<Json>
          crawl_delay_ms?: number
          created_at?: string
          enabled?: boolean
          id?: string
          key: string
          label: string
          last_run_id?: string | null
          locked_until?: string | null
          max_pages_per_run?: number
          notes?: string | null
          robots_body?: string | null
          robots_checked_at?: string | null
          updated_at?: string
        }
        Update: {
          base_url?: string
          config?: NonNullable<Json>
          crawl_delay_ms?: number
          created_at?: string
          enabled?: boolean
          id?: string
          key?: string
          label?: string
          last_run_id?: string | null
          locked_until?: string | null
          max_pages_per_run?: number
          notes?: string | null
          robots_body?: string | null
          robots_checked_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      commissions: {
        Row: {
          agency_commission: number
          agent_amount: number
          agent_id: string
          allocated_by_admin: boolean
          collected_at: string | null
          contact_id: string | null
          created_at: string
          created_by: string
          currency: string
          id: string
          location_text: string | null
          notes: string | null
          organization_id: string
          payer: string
          property_id: string | null
          property_type: string
          rate_source: string | null
          ron_to_eur_rate: number | null
          status: string
          transaction_date: string
          transaction_kind: Database["public"]["Enums"]["transaction_kind"]
          transaction_value: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agency_commission?: number
          agent_amount?: number
          agent_id: string
          allocated_by_admin?: boolean
          collected_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          id?: string
          location_text?: string | null
          notes?: string | null
          organization_id: string
          payer: string
          property_id?: string | null
          property_type: string
          rate_source?: string | null
          ron_to_eur_rate?: number | null
          status?: string
          transaction_date?: string
          transaction_kind: Database["public"]["Enums"]["transaction_kind"]
          transaction_value?: number
          updated_at?: string
        }
        Update: {
          agency_commission?: number
          agent_amount?: number
          agent_id?: string
          allocated_by_admin?: boolean
          collected_at?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          id?: string
          location_text?: string | null
          notes?: string | null
          organization_id?: string
          payer?: string
          property_id?: string | null
          property_type?: string
          rate_source?: string | null
          ron_to_eur_rate?: number | null
          status?: string
          transaction_date?: string
          transaction_kind?: Database["public"]["Enums"]["transaction_kind"]
          transaction_value?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commissions_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commissions_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      company_lookup_cache: {
        Row: {
          cui: string
          fetched_at: string
          found: boolean
          result: Json | null
        }
        ComputedFields: never
        Insert: {
          cui: string
          fetched_at?: string
          found: boolean
          result?: Json | null
        }
        Update: {
          cui?: string
          fetched_at?: string
          found?: boolean
          result?: Json | null
        }
        Relationships: []
      }
      contact_identities: {
        Row: {
          address: string | null
          address_source: string
          birth_date: string | null
          birth_place: string | null
          citizenship: string | null
          cnp_enc: string | null
          confirmed_by: string | null
          contact_id: string
          doc_type: string
          expires_at: string | null
          extracted_at: string | null
          full_name: string
          id: string
          id_issued_on: string | null
          id_issuer: string | null
          id_number_enc: string | null
          id_series_enc: string | null
          sex: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          address_source?: string
          birth_date?: string | null
          birth_place?: string | null
          citizenship?: string | null
          cnp_enc?: string | null
          confirmed_by?: string | null
          contact_id: string
          doc_type?: string
          expires_at?: string | null
          extracted_at?: string | null
          full_name?: string
          id?: string
          id_issued_on?: string | null
          id_issuer?: string | null
          id_number_enc?: string | null
          id_series_enc?: string | null
          sex?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          address_source?: string
          birth_date?: string | null
          birth_place?: string | null
          citizenship?: string | null
          cnp_enc?: string | null
          confirmed_by?: string | null
          contact_id?: string
          doc_type?: string
          expires_at?: string | null
          extracted_at?: string | null
          full_name?: string
          id?: string
          id_issued_on?: string | null
          id_issuer?: string | null
          id_number_enc?: string | null
          id_series_enc?: string | null
          sex?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_identities_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: true
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_requests: {
        Row: {
          agency: string
          created_at: string
          email: string
          id: string
          interest: string
          message: string
          name: string
          phone: string | null
          source_path: string | null
          status: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          agency: string
          created_at?: string
          email: string
          id?: string
          interest: string
          message: string
          name: string
          phone?: string | null
          source_path?: string | null
          status?: string
          user_agent?: string | null
        }
        Update: {
          agency?: string
          created_at?: string
          email?: string
          id?: string
          interest?: string
          message?: string
          name?: string
          phone?: string | null
          source_path?: string | null
          status?: string
          user_agent?: string | null
        }
        Relationships: []
      }
      contacts: {
        Row: {
          assigned_to: string | null
          company: string | null
          created_at: string
          created_by: string | null
          email: string | null
          first_name: string
          gdpr_consent: boolean
          gdpr_consent_at: string | null
          gdpr_consent_by: string | null
          gdpr_consent_history: NonNullable<Json>
          gdpr_consent_method: string | null
          gdpr_withdrawn_at: string | null
          id: string
          last_name: string
          notes: string | null
          organization_id: string
          phone: string | null
          source: string | null
          status: string
          tags: string[]
          type: Database["public"]["Enums"]["contact_type"]
          updated_at: string
          updated_by: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          company?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string
          gdpr_consent?: boolean
          gdpr_consent_at?: string | null
          gdpr_consent_by?: string | null
          gdpr_consent_history?: NonNullable<Json>
          gdpr_consent_method?: string | null
          gdpr_withdrawn_at?: string | null
          id?: string
          last_name?: string
          notes?: string | null
          organization_id: string
          phone?: string | null
          source?: string | null
          status?: string
          tags?: string[]
          type?: Database["public"]["Enums"]["contact_type"]
          updated_at?: string
          updated_by?: string | null
          whatsapp?: string | null
        }
        Update: {
          assigned_to?: string | null
          company?: string | null
          created_at?: string
          created_by?: string | null
          email?: string | null
          first_name?: string
          gdpr_consent?: boolean
          gdpr_consent_at?: string | null
          gdpr_consent_by?: string | null
          gdpr_consent_history?: NonNullable<Json>
          gdpr_consent_method?: string | null
          gdpr_withdrawn_at?: string | null
          id?: string
          last_name?: string
          notes?: string | null
          organization_id?: string
          phone?: string | null
          source?: string | null
          status?: string
          tags?: string[]
          type?: Database["public"]["Enums"]["contact_type"]
          updated_at?: string
          updated_by?: string | null
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_deletion_requests: {
        Row: {
          contract_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          id: string
          organization_id: string
          reason: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          organization_id: string
          reason: string
          requested_by: string
          status?: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          id?: string
          organization_id?: string
          reason?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_deletion_requests_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_deletion_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_documents: {
        Row: {
          contract_id: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          organization_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          organization_id: string
          storage_path: string
        }
        Update: {
          contract_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          organization_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_documents_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_number_counters: {
        Row: {
          last_number: number
          organization_id: string
          year: number
        }
        ComputedFields: never
        Insert: {
          last_number?: number
          organization_id: string
          year: number
        }
        Update: {
          last_number?: number
          organization_id?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "contract_number_counters_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_number_series: {
        Row: {
          kind: string
          next_number: number
          organization_id: string
          series: string
          start_number: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          kind: string
          next_number?: number
          organization_id: string
          series?: string
          start_number?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          kind?: string
          next_number?: number
          organization_id?: string
          series?: string
          start_number?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_number_series_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_parties: {
        Row: {
          address: string | null
          address_source: string | null
          birth_date: string | null
          birth_place: string | null
          citizenship: string | null
          cnp_enc: string | null
          confirmed_by: string | null
          contact_id: string | null
          contract_id: string
          created_at: string
          doc_type: string | null
          email: string | null
          expires_at: string | null
          extracted_at: string | null
          full_name: string
          id: string
          id_issued_on: string | null
          id_issuer: string | null
          id_number_enc: string | null
          id_series_enc: string | null
          organization_id: string
          phone: string | null
          role: string
          sex: string | null
          sign_order: number
          signature_ip: string | null
          signature_path: string | null
          signature_user_agent: string | null
          signed_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          address_source?: string | null
          birth_date?: string | null
          birth_place?: string | null
          citizenship?: string | null
          cnp_enc?: string | null
          confirmed_by?: string | null
          contact_id?: string | null
          contract_id: string
          created_at?: string
          doc_type?: string | null
          email?: string | null
          expires_at?: string | null
          extracted_at?: string | null
          full_name: string
          id?: string
          id_issued_on?: string | null
          id_issuer?: string | null
          id_number_enc?: string | null
          id_series_enc?: string | null
          organization_id: string
          phone?: string | null
          role: string
          sex?: string | null
          sign_order?: number
          signature_ip?: string | null
          signature_path?: string | null
          signature_user_agent?: string | null
          signed_at?: string | null
        }
        Update: {
          address?: string | null
          address_source?: string | null
          birth_date?: string | null
          birth_place?: string | null
          citizenship?: string | null
          cnp_enc?: string | null
          confirmed_by?: string | null
          contact_id?: string | null
          contract_id?: string
          created_at?: string
          doc_type?: string | null
          email?: string | null
          expires_at?: string | null
          extracted_at?: string | null
          full_name?: string
          id?: string
          id_issued_on?: string | null
          id_issuer?: string | null
          id_number_enc?: string | null
          id_series_enc?: string | null
          organization_id?: string
          phone?: string | null
          role?: string
          sex?: string | null
          sign_order?: number
          signature_ip?: string | null
          signature_path?: string | null
          signature_user_agent?: string | null
          signed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_parties_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_parties_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_parties_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_signature_tokens: {
        Row: {
          contract_id: string
          created_at: string
          expires_at: string
          id: string
          party_id: string
          token_hash: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          created_at?: string
          expires_at: string
          id?: string
          party_id: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          contract_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          party_id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_signature_tokens_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_signature_tokens_party_id_fkey"
            columns: ["party_id"]
            isOneToOne: false
            referencedRelation: "contract_parties"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_templates: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          name: string
          organization_id: string | null
          source_template_id: string | null
          standard_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind: string
          name: string
          organization_id?: string | null
          source_template_id?: string | null
          standard_code?: string | null
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          name?: string
          organization_id?: string | null
          source_template_id?: string | null
          standard_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contract_templates_source_template_id_fkey"
            columns: ["source_template_id"]
            isOneToOne: false
            referencedRelation: "contract_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_translations: {
        Row: {
          created_at: string
          id: string
          language: string
          prompt_version: number
          segments: NonNullable<Json>
          source_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          language: string
          prompt_version: number
          segments: NonNullable<Json>
          source_hash: string
        }
        Update: {
          created_at?: string
          id?: string
          language?: string
          prompt_version?: number
          segments?: NonNullable<Json>
          source_hash?: string
        }
        Relationships: []
      }
      contracts: {
        Row: {
          assigned_to: string | null
          body: string
          commission: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          currency: string | null
          data: NonNullable<Json>
          deleted_at: string | null
          deleted_by: string | null
          deletion_reason: string | null
          deletion_requested_by: string | null
          doc_number: number | null
          doc_number_released: boolean
          doc_series: string | null
          document_path: string | null
          duration_days: number | null
          id: string
          kind: string
          lead_id: string | null
          number: string | null
          organization_id: string
          price: number | null
          property_id: string | null
          sent_at: string | null
          signed_at: string | null
          signed_document_path: string | null
          status: string
          template_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          body?: string
          commission?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          data?: NonNullable<Json>
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          deletion_requested_by?: string | null
          doc_number?: number | null
          doc_number_released?: boolean
          doc_series?: string | null
          document_path?: string | null
          duration_days?: number | null
          id?: string
          kind: string
          lead_id?: string | null
          number?: string | null
          organization_id: string
          price?: number | null
          property_id?: string | null
          sent_at?: string | null
          signed_at?: string | null
          signed_document_path?: string | null
          status?: string
          template_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          body?: string
          commission?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string | null
          data?: NonNullable<Json>
          deleted_at?: string | null
          deleted_by?: string | null
          deletion_reason?: string | null
          deletion_requested_by?: string | null
          doc_number?: number | null
          doc_number_released?: boolean
          doc_series?: string | null
          document_path?: string | null
          duration_days?: number | null
          id?: string
          kind?: string
          lead_id?: string | null
          number?: string | null
          organization_id?: string
          price?: number | null
          property_id?: string | null
          sent_at?: string | null
          signed_at?: string | null
          signed_document_path?: string | null
          status?: string
          template_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "contracts_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contracts_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "contract_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_job_nonces: {
        Row: {
          created_at: string
          purpose: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          purpose: string
          token: string
        }
        Update: {
          created_at?: string
          purpose?: string
          token?: string
        }
        Relationships: []
      }
      daily_briefs: {
        Row: {
          ai_attempted: boolean
          ai_sentence: string | null
          brief_date: string
          created_at: string
          data: NonNullable<Json>
          id: string
          organization_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_attempted?: boolean
          ai_sentence?: string | null
          brief_date: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          organization_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_attempted?: boolean
          ai_sentence?: string | null
          brief_date?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          organization_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      development_clone_jobs: {
        Row: {
          attempts: number
          created_at: string
          current_item: Json | null
          development_id: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          operation: string
          organization_id: string
          processed: number
          property_ids: string[]
          requested_by: string
          result: NonNullable<Json>
          started_at: string | null
          status: string
          total: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          current_item?: Json | null
          development_id: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          operation?: string
          organization_id: string
          processed?: number
          property_ids: string[]
          requested_by: string
          result?: NonNullable<Json>
          started_at?: string | null
          status?: string
          total?: number
        }
        Update: {
          attempts?: number
          created_at?: string
          current_item?: Json | null
          development_id?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          operation?: string
          organization_id?: string
          processed?: number
          property_ids?: string[]
          requested_by?: string
          result?: NonNullable<Json>
          started_at?: string | null
          status?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "development_clone_jobs_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_clone_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      development_images: {
        Row: {
          created_at: string
          created_by: string | null
          development_id: string
          height: number | null
          id: string
          is_floor_plan: boolean
          is_primary: boolean
          organization_id: string
          position: number
          storage_path: string
          updated_at: string
          url: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          development_id: string
          height?: number | null
          id?: string
          is_floor_plan?: boolean
          is_primary?: boolean
          organization_id: string
          position?: number
          storage_path: string
          updated_at?: string
          url: string
          width?: number | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          development_id?: string
          height?: number | null
          id?: string
          is_floor_plan?: boolean
          is_primary?: boolean
          organization_id?: string
          position?: number
          storage_path?: string
          updated_at?: string
          url?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "development_images_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_images_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      development_portal_jobs: {
        Row: {
          attempts: number
          batch_transaction: string | null
          changes: Json | null
          created_at: string
          current_item: Json | null
          development_id: string
          enabled: boolean
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          organization_id: string
          portal_key: string
          processed: number
          property_ids: string[]
          requested_by: string
          result: NonNullable<Json>
          started_at: string | null
          status: string
          total: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_transaction?: string | null
          changes?: Json | null
          created_at?: string
          current_item?: Json | null
          development_id: string
          enabled: boolean
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          organization_id: string
          portal_key: string
          processed?: number
          property_ids?: string[]
          requested_by: string
          result?: NonNullable<Json>
          started_at?: string | null
          status?: string
          total?: number
        }
        Update: {
          attempts?: number
          batch_transaction?: string | null
          changes?: Json | null
          created_at?: string
          current_item?: Json | null
          development_id?: string
          enabled?: boolean
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          organization_id?: string
          portal_key?: string
          processed?: number
          property_ids?: string[]
          requested_by?: string
          result?: NonNullable<Json>
          started_at?: string | null
          status?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "development_portal_jobs_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_portal_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      development_portal_publications: {
        Row: {
          confirmed_property_ids: string[]
          connection_id: string | null
          desired_active: boolean
          development_id: string
          etag: string | null
          external_uuid: string | null
          id: string
          last_error: string | null
          last_event_at: string | null
          organization_id: string
          payload_hash: string | null
          photos_hash: string | null
          portal: string
          portal_env: string | null
          public_url: string | null
          published_at: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confirmed_property_ids?: string[]
          connection_id?: string | null
          desired_active?: boolean
          development_id: string
          etag?: string | null
          external_uuid?: string | null
          id?: string
          last_error?: string | null
          last_event_at?: string | null
          organization_id: string
          payload_hash?: string | null
          photos_hash?: string | null
          portal?: string
          portal_env?: string | null
          public_url?: string | null
          published_at?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          confirmed_property_ids?: string[]
          connection_id?: string | null
          desired_active?: boolean
          development_id?: string
          etag?: string | null
          external_uuid?: string | null
          id?: string
          last_error?: string | null
          last_event_at?: string | null
          organization_id?: string
          payload_hash?: string | null
          photos_hash?: string | null
          portal?: string
          portal_env?: string | null
          public_url?: string | null
          published_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "development_portal_publications_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "portal_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_portal_publications_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "development_portal_publications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      development_portal_selections: {
        Row: {
          development_id: string
          enabled: boolean
          portal_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          development_id: string
          enabled?: boolean
          portal_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          development_id?: string
          enabled?: boolean
          portal_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "development_portal_selections_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
        ]
      }
      developments: {
        Row: {
          address: string | null
          amenities: string[]
          area_from: number | null
          area_to: number | null
          assigned_to: string | null
          buildings_count: number | null
          ceiling_height_from_cm: number | null
          ceiling_height_to_cm: number | null
          city: string | null
          construction_stage: string | null
          construction_start_date: string | null
          county: string | null
          county_siruta_code: number | null
          created_at: string
          created_by: string | null
          currency: string
          deleted_at: string | null
          delivery_date: string | null
          description: string | null
          developer_email: string | null
          developer_name: string | null
          developer_phone: string | null
          developer_website: string | null
          district: string | null
          estate_type: string | null
          floors_count: number | null
          id: string
          lat: number | null
          lng: number | null
          locality_siruta_code: number | null
          location_precise: boolean
          name: string
          net_area_m2: number | null
          number_of_rooms: string | null
          on_demand: boolean
          organization_id: string
          price_from: number | null
          price_per_sqm_from: number | null
          price_to: number | null
          remote_services: boolean
          status: string
          storia_auto_extend: boolean
          storia_hide_price: boolean
          street: string | null
          street_number: string | null
          total_units: number | null
          uat_siruta_code: number | null
          updated_at: string
          video_url: string | null
          virtual_tour_url: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          amenities?: string[]
          area_from?: number | null
          area_to?: number | null
          assigned_to?: string | null
          buildings_count?: number | null
          ceiling_height_from_cm?: number | null
          ceiling_height_to_cm?: number | null
          city?: string | null
          construction_stage?: string | null
          construction_start_date?: string | null
          county?: string | null
          county_siruta_code?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          delivery_date?: string | null
          description?: string | null
          developer_email?: string | null
          developer_name?: string | null
          developer_phone?: string | null
          developer_website?: string | null
          district?: string | null
          estate_type?: string | null
          floors_count?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          locality_siruta_code?: number | null
          location_precise?: boolean
          name: string
          net_area_m2?: number | null
          number_of_rooms?: string | null
          on_demand?: boolean
          organization_id: string
          price_from?: number | null
          price_per_sqm_from?: number | null
          price_to?: number | null
          remote_services?: boolean
          status?: string
          storia_auto_extend?: boolean
          storia_hide_price?: boolean
          street?: string | null
          street_number?: string | null
          total_units?: number | null
          uat_siruta_code?: number | null
          updated_at?: string
          video_url?: string | null
          virtual_tour_url?: string | null
        }
        Update: {
          address?: string | null
          amenities?: string[]
          area_from?: number | null
          area_to?: number | null
          assigned_to?: string | null
          buildings_count?: number | null
          ceiling_height_from_cm?: number | null
          ceiling_height_to_cm?: number | null
          city?: string | null
          construction_stage?: string | null
          construction_start_date?: string | null
          county?: string | null
          county_siruta_code?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          delivery_date?: string | null
          description?: string | null
          developer_email?: string | null
          developer_name?: string | null
          developer_phone?: string | null
          developer_website?: string | null
          district?: string | null
          estate_type?: string | null
          floors_count?: number | null
          id?: string
          lat?: number | null
          lng?: number | null
          locality_siruta_code?: number | null
          location_precise?: boolean
          name?: string
          net_area_m2?: number | null
          number_of_rooms?: string | null
          on_demand?: boolean
          organization_id?: string
          price_from?: number | null
          price_per_sqm_from?: number | null
          price_to?: number | null
          remote_services?: boolean
          status?: string
          storia_auto_extend?: boolean
          storia_hide_price?: boolean
          street?: string | null
          street_number?: string | null
          total_units?: number | null
          uat_siruta_code?: number | null
          updated_at?: string
          video_url?: string | null
          virtual_tour_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "developments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          created_at: string
          created_by: string | null
          entity_id: string
          entity_type: string
          id: string
          mime_type: string | null
          name: string
          organization_id: string
          size_bytes: number | null
          storage_path: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          entity_id: string
          entity_type: string
          id?: string
          mime_type?: string | null
          name: string
          organization_id: string
          size_bytes?: number | null
          storage_path: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          mime_type?: string | null
          name?: string
          organization_id?: string
          size_bytes?: number | null
          storage_path?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      dynamic_feed_portals: {
        Row: {
          activation_config: NonNullable<Json>
          activation_mode: string
          active: boolean
          agency_visible: boolean
          created_at: string
          created_by: string | null
          display_name: string
          integration_mode: string
          key_prefix: string
          logo_path: string | null
          propertybook_xml_enabled: boolean
          public_description: string | null
          rate_limit_per_minute: number
          show_public: boolean
          slug: string
          updated_at: string
          website: string
          xml_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          activation_config?: NonNullable<Json>
          activation_mode?: string
          active?: boolean
          agency_visible?: boolean
          created_at?: string
          created_by?: string | null
          display_name: string
          integration_mode?: string
          key_prefix: string
          logo_path?: string | null
          propertybook_xml_enabled?: boolean
          public_description?: string | null
          rate_limit_per_minute?: number
          show_public?: boolean
          slug: string
          updated_at?: string
          website: string
          xml_enabled?: boolean
        }
        Update: {
          activation_config?: NonNullable<Json>
          activation_mode?: string
          active?: boolean
          agency_visible?: boolean
          created_at?: string
          created_by?: string | null
          display_name?: string
          integration_mode?: string
          key_prefix?: string
          logo_path?: string | null
          propertybook_xml_enabled?: boolean
          public_description?: string | null
          rate_limit_per_minute?: number
          show_public?: boolean
          slug?: string
          updated_at?: string
          website?: string
          xml_enabled?: boolean
        }
        Relationships: []
      }
      email_attachments: {
        Row: {
          checksum: string | null
          content_type: string
          created_at: string
          filename: string
          id: string
          message_id: string
          rejected_reason: string | null
          size_bytes: number
          status: string
          storage_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checksum?: string | null
          content_type: string
          created_at?: string
          filename: string
          id?: string
          message_id: string
          rejected_reason?: string | null
          size_bytes?: number
          status?: string
          storage_path?: string | null
          updated_at?: string
        }
        Update: {
          checksum?: string | null
          content_type?: string
          created_at?: string
          filename?: string
          id?: string
          message_id?: string
          rejected_reason?: string | null
          size_bytes?: number
          status?: string
          storage_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_attachments_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "email_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      email_events: {
        Row: {
          error_code: string | null
          event_key: string
          event_type: string
          id: string
          message_id: string | null
          occurred_at: string | null
          provider: string
          provider_message_id: string | null
          reason: string | null
          received_at: string
          recipient_hash: string | null
          severity: string | null
        }
        ComputedFields: never
        Insert: {
          error_code?: string | null
          event_key: string
          event_type: string
          id?: string
          message_id?: string | null
          occurred_at?: string | null
          provider?: string
          provider_message_id?: string | null
          reason?: string | null
          received_at?: string
          recipient_hash?: string | null
          severity?: string | null
        }
        Update: {
          error_code?: string | null
          event_key?: string
          event_type?: string
          id?: string
          message_id?: string | null
          occurred_at?: string | null
          provider?: string
          provider_message_id?: string | null
          reason?: string | null
          received_at?: string
          recipient_hash?: string | null
          severity?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "email_events_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "email_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      email_jobs: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string
          id: string
          kind: string
          last_error: string | null
          locked_until: string | null
          max_attempts: number
          message_id: string | null
          next_retry_at: string
          payload: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key: string
          id?: string
          kind: string
          last_error?: string | null
          locked_until?: string | null
          max_attempts?: number
          message_id?: string | null
          next_retry_at?: string
          payload?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string
          id?: string
          kind?: string
          last_error?: string | null
          locked_until?: string | null
          max_attempts?: number
          message_id?: string | null
          next_retry_at?: string
          payload?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_jobs_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "email_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      email_messages: {
        Row: {
          cc_emails: string[]
          created_at: string
          delivered_at: string | null
          delivery_status: string
          direction: string
          error_code: string | null
          from_email: string
          from_name: string | null
          has_attachments: boolean
          html_body: string | null
          id: string
          in_reply_to: string | null
          is_read: boolean
          last_error: string | null
          mailbox_id: string
          message_references: string[]
          provider: string
          provider_message_id: string | null
          received_at: string | null
          reply_to: string | null
          send_key: string | null
          sent_at: string | null
          size_bytes: number | null
          status: string
          stripped_text: string | null
          subject: string | null
          text_body: string | null
          thread_id: string | null
          to_emails: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cc_emails?: string[]
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          direction: string
          error_code?: string | null
          from_email: string
          from_name?: string | null
          has_attachments?: boolean
          html_body?: string | null
          id?: string
          in_reply_to?: string | null
          is_read?: boolean
          last_error?: string | null
          mailbox_id: string
          message_references?: string[]
          provider?: string
          provider_message_id?: string | null
          received_at?: string | null
          reply_to?: string | null
          send_key?: string | null
          sent_at?: string | null
          size_bytes?: number | null
          status?: string
          stripped_text?: string | null
          subject?: string | null
          text_body?: string | null
          thread_id?: string | null
          to_emails?: string[]
          updated_at?: string
        }
        Update: {
          cc_emails?: string[]
          created_at?: string
          delivered_at?: string | null
          delivery_status?: string
          direction?: string
          error_code?: string | null
          from_email?: string
          from_name?: string | null
          has_attachments?: boolean
          html_body?: string | null
          id?: string
          in_reply_to?: string | null
          is_read?: boolean
          last_error?: string | null
          mailbox_id?: string
          message_references?: string[]
          provider?: string
          provider_message_id?: string | null
          received_at?: string | null
          reply_to?: string | null
          send_key?: string | null
          sent_at?: string | null
          size_bytes?: number | null
          status?: string
          stripped_text?: string | null
          subject?: string | null
          text_body?: string | null
          thread_id?: string | null
          to_emails?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_messages_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "email_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      email_threads: {
        Row: {
          created_at: string
          id: string
          last_direction: string | null
          last_message_at: string | null
          mailbox_id: string
          message_count: number
          participants: string[]
          previous_status: string | null
          status: string
          subject: string | null
          subject_key: string
          trashed_at: string | null
          unread_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_direction?: string | null
          last_message_at?: string | null
          mailbox_id: string
          message_count?: number
          participants?: string[]
          previous_status?: string | null
          status?: string
          subject?: string | null
          subject_key: string
          trashed_at?: string | null
          unread_count?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          last_direction?: string | null
          last_message_at?: string | null
          mailbox_id?: string
          message_count?: number
          participants?: string[]
          previous_status?: string | null
          status?: string
          subject?: string | null
          subject_key?: string
          trashed_at?: string | null
          unread_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_threads_mailbox_id_fkey"
            columns: ["mailbox_id"]
            isOneToOne: false
            referencedRelation: "mailboxes"
            referencedColumns: ["id"]
          },
        ]
      }
      exchange_rates: {
        Row: {
          day: string
          eur_ron: number
          source: string
        }
        ComputedFields: never
        Insert: {
          day: string
          eur_ron: number
          source?: string
        }
        Update: {
          day?: string
          eur_ron?: number
          source?: string
        }
        Relationships: []
      }
      extension_idempotency: {
        Row: {
          created_at: string
          idempotency_key: string
          property_id: string | null
          request_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          idempotency_key: string
          property_id?: string | null
          request_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          idempotency_key?: string
          property_id?: string | null
          request_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      extension_rate_windows: {
        Row: {
          request_count: number
          token_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          request_count?: number
          token_id: string
          window_start: string
        }
        Update: {
          request_count?: number
          token_id?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "extension_rate_windows_token_id_fkey"
            columns: ["token_id"]
            isOneToOne: false
            referencedRelation: "extension_tokens"
            referencedColumns: ["id"]
          },
        ]
      }
      extension_tokens: {
        Row: {
          created_at: string
          device_name: string
          id: string
          last_used_at: string | null
          organization_id: string
          revoked_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_name?: string
          id?: string
          last_used_at?: string | null
          organization_id: string
          revoked_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_name?: string
          id?: string
          last_used_at?: string | null
          organization_id?: string
          revoked_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      facebook_group_posts: {
        Row: {
          created_at: string
          group_key: string
          group_name: string | null
          group_url: string
          id: string
          organization_id: string
          posted_at: string
          property_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_key: string
          group_name?: string | null
          group_url: string
          id?: string
          organization_id: string
          posted_at?: string
          property_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          group_key?: string
          group_name?: string | null
          group_url?: string
          id?: string
          organization_id?: string
          posted_at?: string
          property_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "facebook_group_posts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      generated_video_clips: {
        Row: {
          created_at: string
          created_by: string
          duration_sec: number
          file_name: string
          format: string
          id: string
          music_artist: string | null
          music_kind: string
          music_license: string | null
          music_style: string | null
          music_title: string | null
          music_track_id: string | null
          organization_id: string
          property_id: string | null
          property_reference: string | null
          property_title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          duration_sec: number
          file_name: string
          format: string
          id: string
          music_artist?: string | null
          music_kind: string
          music_license?: string | null
          music_style?: string | null
          music_title?: string | null
          music_track_id?: string | null
          organization_id: string
          property_id?: string | null
          property_reference?: string | null
          property_title: string
        }
        Update: {
          created_at?: string
          created_by?: string
          duration_sec?: number
          file_name?: string
          format?: string
          id?: string
          music_artist?: string | null
          music_kind?: string
          music_license?: string | null
          music_style?: string | null
          music_title?: string | null
          music_track_id?: string | null
          organization_id?: string
          property_id?: string | null
          property_reference?: string | null
          property_title?: string
        }
        Relationships: [
          {
            foreignKeyName: "generated_video_clips_music_track_id_fkey"
            columns: ["music_track_id"]
            isOneToOne: false
            referencedRelation: "video_music_tracks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_video_clips_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "generated_video_clips_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      geocode_postal_cache: {
        Row: {
          coord_key: string
          created_at: string
          postal_code: string | null
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coord_key: string
          created_at?: string
          postal_code?: string | null
          source: string
          updated_at?: string
        }
        Update: {
          coord_key?: string
          created_at?: string
          postal_code?: string | null
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          metric: string
          organization_id: string
          period: string
          progress: number
          target: number
          updated_at: string
          updated_by: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          metric: string
          organization_id: string
          period?: string
          progress?: number
          target?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          metric?: string
          organization_id?: string
          period?: string
          progress?: number
          target?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "goals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      google_business_connections: {
        Row: {
          account_id: string | null
          connected_at: string | null
          connected_by: string | null
          created_at: string
          disconnected_at: string | null
          id: string
          location_address: string | null
          location_id: string | null
          location_name: string | null
          location_phone: string | null
          organization_id: string
          refresh_token_enc: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          location_address?: string | null
          location_id?: string | null
          location_name?: string | null
          location_phone?: string | null
          organization_id: string
          refresh_token_enc?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string | null
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          location_address?: string | null
          location_id?: string | null
          location_name?: string | null
          location_phone?: string | null
          organization_id?: string
          refresh_token_enc?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_business_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      google_business_posts: {
        Row: {
          account_id: string
          checked_at: string | null
          created_at: string
          cta: string
          google_post_name: string | null
          id: string
          image_id: string | null
          location_id: string
          organization_id: string
          posted_by: string | null
          property_id: string
          published_at: string | null
          search_url: string | null
          status: string
          summary: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          checked_at?: string | null
          created_at?: string
          cta: string
          google_post_name?: string | null
          id?: string
          image_id?: string | null
          location_id: string
          organization_id: string
          posted_by?: string | null
          property_id: string
          published_at?: string | null
          search_url?: string | null
          status?: string
          summary: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          checked_at?: string | null
          created_at?: string
          cta?: string
          google_post_name?: string | null
          id?: string
          image_id?: string | null
          location_id?: string
          organization_id?: string
          posted_by?: string | null
          property_id?: string
          published_at?: string | null
          search_url?: string | null
          status?: string
          summary?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "google_business_posts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "google_business_posts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      habitoo_news: {
        Row: {
          body: string
          created_at: string
          created_by: string | null
          id: string
          link_url: string | null
          published: boolean
          published_at: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          link_url?: string | null
          published?: boolean
          published_at?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string | null
          id?: string
          link_url?: string | null
          published?: boolean
          published_at?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      habitoo_news_reads: {
        Row: {
          news_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          news_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          news_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "habitoo_news_reads_news_id_fkey"
            columns: ["news_id"]
            isOneToOne: false
            referencedRelation: "habitoo_news"
            referencedColumns: ["id"]
          },
        ]
      }
      home_action_preferences: {
        Row: {
          action_key: string
          ignored: boolean
          organization_id: string
          snoozed_until: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_key: string
          ignored?: boolean
          organization_id: string
          snoozed_until?: string | null
          user_id: string
        }
        Update: {
          action_key?: string
          ignored?: boolean
          organization_id?: string
          snoozed_until?: string | null
          user_id?: string
        }
        Relationships: []
      }
      home_calculator_settings: {
        Row: {
          config: NonNullable<Json>
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      homedirect_listings: {
        Row: {
          external_id: string
          homedirect_id: string | null
          id: string
          organization_id: string
          property_id: string
          short_id: string | null
          slug: string | null
          status: string
          transaction: string
          updated_at: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          external_id: string
          homedirect_id?: string | null
          id?: string
          organization_id: string
          property_id: string
          short_id?: string | null
          slug?: string | null
          status: string
          transaction: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          external_id?: string
          homedirect_id?: string | null
          id?: string
          organization_id?: string
          property_id?: string
          short_id?: string | null
          slug?: string | null
          status?: string
          transaction?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      homedirect_location_cache: {
        Row: {
          cache_key: string
          fetched_at: string
          kind: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          fetched_at?: string
          kind: string
          payload: NonNullable<Json>
        }
        Update: {
          cache_key?: string
          fetched_at?: string
          kind?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      homezz_areas: {
        Row: {
          city_id: number
          id: number
          lat: number | null
          lng: number | null
          name: string
        }
        ComputedFields: never
        Insert: {
          city_id: number
          id: number
          lat?: number | null
          lng?: number | null
          name: string
        }
        Update: {
          city_id?: number
          id?: number
          lat?: number | null
          lng?: number | null
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "homezz_areas_city_id_fkey"
            columns: ["city_id"]
            isOneToOne: false
            referencedRelation: "homezz_cities"
            referencedColumns: ["id"]
          },
        ]
      }
      homezz_cities: {
        Row: {
          country_code: string
          county_code: string
          id: number
          lat: number | null
          lng: number | null
          name: string
        }
        ComputedFields: never
        Insert: {
          country_code?: string
          county_code: string
          id: number
          lat?: number | null
          lng?: number | null
          name: string
        }
        Update: {
          country_code?: string
          county_code?: string
          id?: number
          lat?: number | null
          lng?: number | null
          name?: string
        }
        Relationships: []
      }
      immoflux_connections: {
        Row: {
          api_key_encrypted: string
          credential_digest: string
          enabled: boolean
          host: string
          organization_id: string
          slug: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          api_key_encrypted: string
          credential_digest: string
          enabled?: boolean
          host: string
          organization_id: string
          slug: string
          updated_at?: string
          updated_by: string
        }
        Update: {
          api_key_encrypted?: string
          credential_digest?: string
          enabled?: boolean
          host?: string
          organization_id?: string
          slug?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "immoflux_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      immoflux_import_jobs: {
        Row: {
          created_at: string
          error_count: number
          existing_count: number
          finished_at: string | null
          id: string
          image_job_id: string | null
          imported_count: number
          last_error: string | null
          last_page: number | null
          locked_until: string | null
          mode: string
          next_index: number
          next_page: number
          organization_id: string
          page_signature: string | null
          report: NonNullable<Json>
          requested_by: string
          started_at: string | null
          status: string
          status_failures: number
          status_step: number
          total: number | null
          unmapped_codes: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_count?: number
          existing_count?: number
          finished_at?: string | null
          id?: string
          image_job_id?: string | null
          imported_count?: number
          last_error?: string | null
          last_page?: number | null
          locked_until?: string | null
          mode?: string
          next_index?: number
          next_page?: number
          organization_id: string
          page_signature?: string | null
          report?: NonNullable<Json>
          requested_by: string
          started_at?: string | null
          status?: string
          status_failures?: number
          status_step?: number
          total?: number | null
          unmapped_codes?: string[]
        }
        Update: {
          created_at?: string
          error_count?: number
          existing_count?: number
          finished_at?: string | null
          id?: string
          image_job_id?: string | null
          imported_count?: number
          last_error?: string | null
          last_page?: number | null
          locked_until?: string | null
          mode?: string
          next_index?: number
          next_page?: number
          organization_id?: string
          page_signature?: string | null
          report?: NonNullable<Json>
          requested_by?: string
          started_at?: string | null
          status?: string
          status_failures?: number
          status_step?: number
          total?: number | null
          unmapped_codes?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "immoflux_import_jobs_image_job_id_fkey"
            columns: ["image_job_id"]
            isOneToOne: false
            referencedRelation: "property_import_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "immoflux_import_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      imo24_image_retries: {
        Row: {
          attempts: number
          organization_id: string
          property_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          organization_id: string
          property_id: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          organization_id?: string
          property_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "imo24_image_retries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imo24_image_retries_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      imobiliare_agents: {
        Row: {
          created_at: string
          email: string | null
          external_agent_id: string
          organization_id: string
          profile_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          external_agent_id: string
          organization_id: string
          profile_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          external_agent_id?: string
          organization_id?: string
          profile_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "imobiliare_agents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      imobiliare_locations: {
        Row: {
          city_name: string | null
          city_normalized: string | null
          county_name: string | null
          county_normalized: string | null
          depth: number
          id: number
          is_hidden: boolean
          name: string
          name_normalized: string
          parent_id: number | null
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          city_name?: string | null
          city_normalized?: string | null
          county_name?: string | null
          county_normalized?: string | null
          depth: number
          id: number
          is_hidden?: boolean
          name: string
          name_normalized: string
          parent_id?: number | null
          synced_at?: string
        }
        Update: {
          city_name?: string | null
          city_normalized?: string | null
          county_name?: string | null
          county_normalized?: string | null
          depth?: number
          id?: number
          is_hidden?: boolean
          name?: string
          name_normalized?: string
          parent_id?: number | null
          synced_at?: string
        }
        Relationships: []
      }
      imobiliare_promotion_states: {
        Row: {
          id: string
          last_warning: string | null
          manually_stopped: boolean
          organization_id: string
          promotion_id: string
          property_id: string
          reference: string
          updated_at: string
          value_boolean: boolean | null
          value_numeric: number | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          last_warning?: string | null
          manually_stopped?: boolean
          organization_id: string
          promotion_id: string
          property_id: string
          reference: string
          updated_at?: string
          value_boolean?: boolean | null
          value_numeric?: number | null
        }
        Update: {
          id?: string
          last_warning?: string | null
          manually_stopped?: boolean
          organization_id?: string
          promotion_id?: string
          property_id?: string
          reference?: string
          updated_at?: string
          value_boolean?: boolean | null
          value_numeric?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "imobiliare_promotion_states_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "imobiliare_promotion_states_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      imopedia_areas: {
        Row: {
          area: string
          area_normalized: string
          depth: number
          id: number
          parent_id: number | null
          region_id: number
          synced_at: string
          usable_in_api: boolean
        }
        ComputedFields: never
        Insert: {
          area: string
          area_normalized: string
          depth: number
          id: number
          parent_id?: number | null
          region_id: number
          synced_at?: string
          usable_in_api?: boolean
        }
        Update: {
          area?: string
          area_normalized?: string
          depth?: number
          id?: number
          parent_id?: number | null
          region_id?: number
          synced_at?: string
          usable_in_api?: boolean
        }
        Relationships: []
      }
      imopedia_listing_files: {
        Row: {
          file_id: string
          id: string
          order: number
          photo_id: string | null
          portal_listing_id: string
          sent_at: string
        }
        ComputedFields: never
        Insert: {
          file_id: string
          id?: string
          order?: number
          photo_id?: string | null
          portal_listing_id: string
          sent_at?: string
        }
        Update: {
          file_id?: string
          id?: string
          order?: number
          photo_id?: string | null
          portal_listing_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "imopedia_listing_files_portal_listing_id_fkey"
            columns: ["portal_listing_id"]
            isOneToOne: false
            referencedRelation: "portal_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      imopedia_regions: {
        Row: {
          id: number
          name: string
          name_normalized: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          id: number
          name: string
          name_normalized: string
          synced_at?: string
        }
        Update: {
          id?: number
          name?: string
          name_normalized?: string
          synced_at?: string
        }
        Relationships: []
      }
      impersonation_requests: {
        Row: {
          approve_token_hash: string | null
          approve_token_used_at: string | null
          created_at: string
          expires_at: string
          id: string
          last_used_at: string | null
          mode: string
          reason: string
          requested_at: string
          responded_at: string | null
          responded_via: string | null
          revoke_token_hash: string | null
          revoke_token_used_at: string | null
          revoked_at: string | null
          revoked_by: string | null
          status: string
          superadmin_id: string
          target_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approve_token_hash?: string | null
          approve_token_used_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          mode?: string
          reason: string
          requested_at?: string
          responded_at?: string | null
          responded_via?: string | null
          revoke_token_hash?: string | null
          revoke_token_used_at?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          superadmin_id: string
          target_user_id: string
          updated_at?: string
        }
        Update: {
          approve_token_hash?: string | null
          approve_token_used_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          mode?: string
          reason?: string
          requested_at?: string
          responded_at?: string | null
          responded_via?: string | null
          revoke_token_hash?: string | null
          revoke_token_used_at?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          superadmin_id?: string
          target_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      lacheie_resend_items: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          external_id: string | null
          id: string
          job_id: string
          organization_id: string
          processed_at: string | null
          property_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          external_id?: string | null
          id?: string
          job_id: string
          organization_id: string
          processed_at?: string | null
          property_id: string
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          external_id?: string | null
          id?: string
          job_id?: string
          organization_id?: string
          processed_at?: string | null
          property_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "lacheie_resend_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "lacheie_resend_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lacheie_resend_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lacheie_resend_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      lacheie_resend_jobs: {
        Row: {
          cancel_requested: boolean
          created_at: string
          failed: number
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string | null
          organization_id: string
          sent: number
          started_at: string | null
          started_by: string | null
          status: string
          total: number
          updated_at: string
          write_rate: number
        }
        ComputedFields: never
        Insert: {
          cancel_requested?: boolean
          created_at?: string
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string | null
          organization_id: string
          sent?: number
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
          updated_at?: string
          write_rate?: number
        }
        Update: {
          cancel_requested?: boolean
          created_at?: string
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string | null
          organization_id?: string
          sent?: number
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
          updated_at?: string
          write_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "lacheie_resend_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_ai_insights: {
        Row: {
          attempts: number
          changes_applied_at: string | null
          created_at: string
          draft: string | null
          draft_language: string | null
          draft_meta: Json | null
          extracted: Json | null
          id: string
          intent: string | null
          lead_id: string
          locked_until: string | null
          message_id: string | null
          organization_id: string
          proposed_changes: NonNullable<Json>
          request_created: boolean
          request_id: string | null
          score: number | null
          score_reason: string | null
          skip_reason: string | null
          source_kind: string
          source_text: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          changes_applied_at?: string | null
          created_at?: string
          draft?: string | null
          draft_language?: string | null
          draft_meta?: Json | null
          extracted?: Json | null
          id?: string
          intent?: string | null
          lead_id: string
          locked_until?: string | null
          message_id?: string | null
          organization_id: string
          proposed_changes?: NonNullable<Json>
          request_created?: boolean
          request_id?: string | null
          score?: number | null
          score_reason?: string | null
          skip_reason?: string | null
          source_kind?: string
          source_text?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          changes_applied_at?: string | null
          created_at?: string
          draft?: string | null
          draft_language?: string | null
          draft_meta?: Json | null
          extracted?: Json | null
          id?: string
          intent?: string | null
          lead_id?: string
          locked_until?: string | null
          message_id?: string | null
          organization_id?: string
          proposed_changes?: NonNullable<Json>
          request_created?: boolean
          request_id?: string | null
          score?: number | null
          score_reason?: string | null
          skip_reason?: string | null
          source_kind?: string
          source_text?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_ai_insights_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ai_insights_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "portal_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_ai_insights_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_events: {
        Row: {
          actor_id: string | null
          created_at: string
          from_stage: Database["public"]["Enums"]["lead_stage"] | null
          id: string
          lead_id: string
          note: string | null
          organization_id: string
          to_stage: Database["public"]["Enums"]["lead_stage"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          from_stage?: Database["public"]["Enums"]["lead_stage"] | null
          id?: string
          lead_id: string
          note?: string | null
          organization_id: string
          to_stage: Database["public"]["Enums"]["lead_stage"]
          updated_at?: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          from_stage?: Database["public"]["Enums"]["lead_stage"] | null
          id?: string
          lead_id?: string
          note?: string | null
          organization_id?: string
          to_stage?: Database["public"]["Enums"]["lead_stage"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          assigned_to: string | null
          campaign: string | null
          contact_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          deleted_by: string | null
          email: string | null
          id: string
          last_interaction_at: string | null
          lost_reason: string | null
          name: string
          next_followup_at: string | null
          notes: string | null
          organization_id: string
          phone: string | null
          pre_delete_stage: Database["public"]["Enums"]["lead_stage"] | null
          property_id: string | null
          request_id: string | null
          score: number
          source: string | null
          stage: Database["public"]["Enums"]["lead_stage"]
          stale: boolean
          updated_at: string
          updated_by: string | null
          value: number | null
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          campaign?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          id?: string
          last_interaction_at?: string | null
          lost_reason?: string | null
          name?: string
          next_followup_at?: string | null
          notes?: string | null
          organization_id: string
          phone?: string | null
          pre_delete_stage?: Database["public"]["Enums"]["lead_stage"] | null
          property_id?: string | null
          request_id?: string | null
          score?: number
          source?: string | null
          stage?: Database["public"]["Enums"]["lead_stage"]
          stale?: boolean
          updated_at?: string
          updated_by?: string | null
          value?: number | null
        }
        Update: {
          assigned_to?: string | null
          campaign?: string | null
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          email?: string | null
          id?: string
          last_interaction_at?: string | null
          lost_reason?: string | null
          name?: string
          next_followup_at?: string | null
          notes?: string | null
          organization_id?: string
          phone?: string | null
          pre_delete_stage?: Database["public"]["Enums"]["lead_stage"] | null
          property_id?: string | null
          request_id?: string | null
          score?: number
          source?: string | null
          stage?: Database["public"]["Enums"]["lead_stage"]
          stale?: boolean
          updated_at?: string
          updated_by?: string | null
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_comments: {
        Row: {
          author_id: string
          author_name: string
          body: string
          created_at: string
          id: string
          listing_id: string
          org_name: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          author_name: string
          body: string
          created_at?: string
          id?: string
          listing_id: string
          org_name?: string | null
        }
        Update: {
          author_id?: string
          author_name?: string
          body?: string
          created_at?: string
          id?: string
          listing_id?: string
          org_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "listing_comments_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_image_jobs: {
        Row: {
          attempts: number
          created_at: string
          id: string
          last_error: string | null
          listing_id: string
          locked_until: string | null
          position: number
          source_url: string
          status: string
          stored_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          last_error?: string | null
          listing_id: string
          locked_until?: string | null
          position: number
          source_url: string
          status?: string
          stored_url?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          last_error?: string | null
          listing_id?: string
          locked_until?: string | null
          position?: number
          source_url?: string
          status?: string
          stored_url?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "listing_image_jobs_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
        ]
      }
      listings: {
        Row: {
          availability: string | null
          bca: string | null
          building_type: string | null
          city: string | null
          city_key: string | null
          county: string | null
          county_key: string | null
          currency: string | null
          description: string | null
          external_id: string
          fingerprint: string | null
          first_seen_at: string
          floor: string | null
          floor_num: number | null
          floors_count: number | null
          furnished: string | null
          has_lift: string | null
          heating: string | null
          id: string
          images: string[] | null
          is_owner: boolean | null
          location: string | null
          min_term: string | null
          neighborhood: string | null
          neighborhood_key: string | null
          owner_type: string | null
          parking: string | null
          phone: string | null
          plot_area: number | null
          price: number | null
          price_per_m2: number | null
          property_type: string | null
          published_at: string | null
          raw_data: Json | null
          rooms: number | null
          scraped_at: string | null
          source: string
          source_city: string | null
          source_county: string | null
          source_neighborhood: string | null
          source_zone: string | null
          surface: number | null
          title: string | null
          transaction_type: string | null
          updated_at: string
          url: string | null
          year_built: number | null
          zone: string | null
          zone_key: string | null
        }
        ComputedFields: never
        Insert: {
          availability?: string | null
          bca?: string | null
          building_type?: string | null
          city?: string | null
          city_key?: never
          county?: string | null
          county_key?: never
          currency?: string | null
          description?: string | null
          external_id: string
          fingerprint?: string | null
          first_seen_at?: string
          floor?: string | null
          floor_num?: never
          floors_count?: number | null
          furnished?: string | null
          has_lift?: string | null
          heating?: string | null
          id?: string
          images?: string[] | null
          is_owner?: boolean | null
          location?: string | null
          min_term?: string | null
          neighborhood?: string | null
          neighborhood_key?: never
          owner_type?: string | null
          parking?: string | null
          phone?: string | null
          plot_area?: number | null
          price?: number | null
          price_per_m2?: number | null
          property_type?: string | null
          published_at?: string | null
          raw_data?: Json | null
          rooms?: number | null
          scraped_at?: string | null
          source: string
          source_city?: string | null
          source_county?: string | null
          source_neighborhood?: string | null
          source_zone?: string | null
          surface?: number | null
          title?: string | null
          transaction_type?: string | null
          updated_at?: string
          url?: string | null
          year_built?: number | null
          zone?: string | null
          zone_key?: never
        }
        Update: {
          availability?: string | null
          bca?: string | null
          building_type?: string | null
          city?: string | null
          city_key?: never
          county?: string | null
          county_key?: never
          currency?: string | null
          description?: string | null
          external_id?: string
          fingerprint?: string | null
          first_seen_at?: string
          floor?: string | null
          floor_num?: never
          floors_count?: number | null
          furnished?: string | null
          has_lift?: string | null
          heating?: string | null
          id?: string
          images?: string[] | null
          is_owner?: boolean | null
          location?: string | null
          min_term?: string | null
          neighborhood?: string | null
          neighborhood_key?: never
          owner_type?: string | null
          parking?: string | null
          phone?: string | null
          plot_area?: number | null
          price?: number | null
          price_per_m2?: number | null
          property_type?: string | null
          published_at?: string | null
          raw_data?: Json | null
          rooms?: number | null
          scraped_at?: string | null
          source?: string
          source_city?: string | null
          source_county?: string | null
          source_neighborhood?: string | null
          source_zone?: string | null
          surface?: number | null
          title?: string | null
          transaction_type?: string | null
          updated_at?: string
          url?: string | null
          year_built?: number | null
          zone?: string | null
          zone_key?: never
        }
        Relationships: []
      }
      mail_outbound_uploads: {
        Row: {
          consumed_at: string | null
          content_type: string
          created_at: string
          created_by: string
          expires_at: string
          filename: string
          id: string
          size_bytes: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          content_type: string
          created_at?: string
          created_by: string
          expires_at?: string
          filename: string
          id?: string
          size_bytes?: number
          storage_path: string
        }
        Update: {
          consumed_at?: string | null
          content_type?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          filename?: string
          id?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: []
      }
      mail_rate_limit_hits: {
        Row: {
          bucket: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          id?: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      mail_webhook_nonces: {
        Row: {
          bucket: string
          created_at: string
          token: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          token: string
        }
        Update: {
          bucket?: string
          created_at?: string
          token?: string
        }
        Relationships: []
      }
      mailboxes: {
        Row: {
          address: string
          created_at: string
          display_name: string | null
          id: string
          is_active: boolean
          organization_id: string | null
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          display_name?: string | null
          id?: string
          is_active?: boolean
          organization_id?: string | null
          scope?: string
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          display_name?: string | null
          id?: string
          is_active?: boolean
          organization_id?: string | null
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mailboxes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      market_dedupe_reviews: {
        Row: {
          candidate_entity_id: string | null
          created_at: string
          id: string
          market_listing_id: string
          reasons: NonNullable<Json>
          resolved_at: string | null
          resolved_by: string | null
          score: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          candidate_entity_id?: string | null
          created_at?: string
          id?: string
          market_listing_id: string
          reasons?: NonNullable<Json>
          resolved_at?: string | null
          resolved_by?: string | null
          score?: number | null
          status?: string
        }
        Update: {
          candidate_entity_id?: string | null
          created_at?: string
          id?: string
          market_listing_id?: string
          reasons?: NonNullable<Json>
          resolved_at?: string | null
          resolved_by?: string | null
          score?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_dedupe_reviews_candidate_entity_id_fkey"
            columns: ["candidate_entity_id"]
            isOneToOne: false
            referencedRelation: "market_entities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_dedupe_reviews_market_listing_id_fkey"
            columns: ["market_listing_id"]
            isOneToOne: false
            referencedRelation: "market_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      market_entities: {
        Row: {
          canonical_market_listing_id: string | null
          construction_year: number | null
          created_at: string
          floor: number | null
          id: string
          identity_hash: string | null
          identity_reasons: NonNullable<Json>
          latitude: number | null
          listing_count: number
          longitude: number | null
          normalized_address: string | null
          normalized_city: string | null
          normalized_district: string | null
          normalized_neighborhood: string | null
          property_type: string | null
          review_required: boolean
          rooms: number | null
          total_floors: number | null
          transaction_type: string | null
          updated_at: string
          usable_area: number | null
        }
        ComputedFields: never
        Insert: {
          canonical_market_listing_id?: string | null
          construction_year?: number | null
          created_at?: string
          floor?: number | null
          id?: string
          identity_hash?: string | null
          identity_reasons?: NonNullable<Json>
          latitude?: number | null
          listing_count?: number
          longitude?: number | null
          normalized_address?: string | null
          normalized_city?: string | null
          normalized_district?: string | null
          normalized_neighborhood?: string | null
          property_type?: string | null
          review_required?: boolean
          rooms?: number | null
          total_floors?: number | null
          transaction_type?: string | null
          updated_at?: string
          usable_area?: number | null
        }
        Update: {
          canonical_market_listing_id?: string | null
          construction_year?: number | null
          created_at?: string
          floor?: number | null
          id?: string
          identity_hash?: string | null
          identity_reasons?: NonNullable<Json>
          latitude?: number | null
          listing_count?: number
          longitude?: number | null
          normalized_address?: string | null
          normalized_city?: string | null
          normalized_district?: string | null
          normalized_neighborhood?: string | null
          property_type?: string | null
          review_required?: boolean
          rooms?: number | null
          total_floors?: number | null
          transaction_type?: string | null
          updated_at?: string
          usable_area?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "market_entities_canonical_market_listing_id_fkey"
            columns: ["canonical_market_listing_id"]
            isOneToOne: false
            referencedRelation: "market_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      market_import_runs: {
        Row: {
          ambiguous_matches: number
          created_at: string
          cross_portal_merges: number
          duplicates_detected: number
          errors: NonNullable<Json>
          finished_at: string | null
          format: string
          id: string
          items_created: number
          items_deactivated: number
          items_invalid: number
          items_received: number
          items_unchanged: number
          items_updated: number
          mode: string
          price_changes: number
          source: string
          started_at: string
          status: string
          status_changes: number
          triggered_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ambiguous_matches?: number
          created_at?: string
          cross_portal_merges?: number
          duplicates_detected?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          format?: string
          id?: string
          items_created?: number
          items_deactivated?: number
          items_invalid?: number
          items_received?: number
          items_unchanged?: number
          items_updated?: number
          mode?: string
          price_changes?: number
          source: string
          started_at?: string
          status?: string
          status_changes?: number
          triggered_by?: string | null
          updated_at?: string
        }
        Update: {
          ambiguous_matches?: number
          created_at?: string
          cross_portal_merges?: number
          duplicates_detected?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          format?: string
          id?: string
          items_created?: number
          items_deactivated?: number
          items_invalid?: number
          items_received?: number
          items_unchanged?: number
          items_updated?: number
          mode?: string
          price_changes?: number
          source?: string
          started_at?: string
          status?: string
          status_changes?: number
          triggered_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      market_listing_enrichments: {
        Row: {
          attempts: number
          complex_confidence: number | null
          complex_name: string | null
          condition: string | null
          condition_confidence: number | null
          cost_usd: number | null
          enriched_at: string
          error_code: string | null
          floor: number | null
          floor_confidence: number | null
          input_hash: string
          market_listing_id: string
          model: string | null
          price_suspect: boolean | null
          price_suspect_confidence: number | null
          price_suspect_kind: string | null
          price_suspect_reason: string | null
          prompt_version: string
          provider: string | null
          real_property_type: string | null
          real_property_type_confidence: number | null
          rooms: number | null
          rooms_confidence: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          complex_confidence?: number | null
          complex_name?: string | null
          condition?: string | null
          condition_confidence?: number | null
          cost_usd?: number | null
          enriched_at?: string
          error_code?: string | null
          floor?: number | null
          floor_confidence?: number | null
          input_hash: string
          market_listing_id: string
          model?: string | null
          price_suspect?: boolean | null
          price_suspect_confidence?: number | null
          price_suspect_kind?: string | null
          price_suspect_reason?: string | null
          prompt_version: string
          provider?: string | null
          real_property_type?: string | null
          real_property_type_confidence?: number | null
          rooms?: number | null
          rooms_confidence?: number | null
          status?: string
        }
        Update: {
          attempts?: number
          complex_confidence?: number | null
          complex_name?: string | null
          condition?: string | null
          condition_confidence?: number | null
          cost_usd?: number | null
          enriched_at?: string
          error_code?: string | null
          floor?: number | null
          floor_confidence?: number | null
          input_hash?: string
          market_listing_id?: string
          model?: string | null
          price_suspect?: boolean | null
          price_suspect_confidence?: number | null
          price_suspect_kind?: string | null
          price_suspect_reason?: string | null
          prompt_version?: string
          provider?: string | null
          real_property_type?: string | null
          real_property_type_confidence?: number | null
          rooms?: number | null
          rooms_confidence?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_listing_enrichments_market_listing_id_fkey"
            columns: ["market_listing_id"]
            isOneToOne: true
            referencedRelation: "market_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      market_listing_snapshots: {
        Row: {
          captured_at: string
          change_type: string
          created_at: string
          currency: string | null
          id: string
          import_run_id: string | null
          market_listing_id: string
          previous_price: number | null
          previous_status: string | null
          price: number | null
          price_per_sqm: number | null
          raw_data: NonNullable<Json>
          status: string | null
        }
        ComputedFields: never
        Insert: {
          captured_at?: string
          change_type?: string
          created_at?: string
          currency?: string | null
          id?: string
          import_run_id?: string | null
          market_listing_id: string
          previous_price?: number | null
          previous_status?: string | null
          price?: number | null
          price_per_sqm?: number | null
          raw_data?: NonNullable<Json>
          status?: string | null
        }
        Update: {
          captured_at?: string
          change_type?: string
          created_at?: string
          currency?: string | null
          id?: string
          import_run_id?: string | null
          market_listing_id?: string
          previous_price?: number | null
          previous_status?: string | null
          price?: number | null
          price_per_sqm?: number | null
          raw_data?: NonNullable<Json>
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "market_listing_snapshots_market_listing_id_fkey"
            columns: ["market_listing_id"]
            isOneToOne: false
            referencedRelation: "market_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      market_listing_sources: {
        Row: {
          created_at: string
          first_seen_at: string
          id: string
          is_active: boolean
          is_primary: boolean
          last_price: number | null
          last_seen_at: string
          market_listing_id: string
          source: string
          source_listing_id: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_seen_at?: string
          id?: string
          is_active?: boolean
          is_primary?: boolean
          last_price?: number | null
          last_seen_at?: string
          market_listing_id: string
          source: string
          source_listing_id?: string | null
          url?: string | null
        }
        Update: {
          created_at?: string
          first_seen_at?: string
          id?: string
          is_active?: boolean
          is_primary?: boolean
          last_price?: number | null
          last_seen_at?: string
          market_listing_id?: string
          source?: string
          source_listing_id?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "market_listing_sources_market_listing_id_fkey"
            columns: ["market_listing_id"]
            isOneToOne: false
            referencedRelation: "market_listings"
            referencedColumns: ["id"]
          },
        ]
      }
      market_listings: {
        Row: {
          address: string | null
          balcony: boolean | null
          bathrooms: number | null
          city: string | null
          condition: string | null
          construction_year: number | null
          county: string | null
          created_at: string
          currency: string | null
          dedupe_reasons: NonNullable<Json>
          dedupe_score: number | null
          dedupe_status: string
          description: string | null
          disappeared_at: string | null
          district: string | null
          features: NonNullable<Json>
          first_seen_at: string
          floor: number | null
          furnished: boolean | null
          id: string
          identity_hash: string | null
          image_url: string | null
          images: Json | null
          import_provider: string | null
          initial_price: number | null
          is_private: boolean | null
          last_import_run_id: string | null
          last_seen_at: string
          latitude: number | null
          longitude: number | null
          market_entity_id: string | null
          neighborhood: string | null
          normalized_address: string | null
          normalized_city: string | null
          normalized_county: string | null
          normalized_district: string | null
          normalized_neighborhood: string | null
          parking: boolean | null
          period: string | null
          price: number | null
          price_changes: number
          price_per_sqm: number | null
          property_type: string | null
          publisher_type: string | null
          raw_data: NonNullable<Json>
          rooms: number | null
          sector: string | null
          source: string
          source_listing_id: string | null
          status: string
          status_changes: number
          title: string | null
          total_area: number | null
          total_floors: number | null
          transaction_type: string | null
          updated_at: string
          url: string | null
          usable_area: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          balcony?: boolean | null
          bathrooms?: number | null
          city?: string | null
          condition?: string | null
          construction_year?: number | null
          county?: string | null
          created_at?: string
          currency?: string | null
          dedupe_reasons?: NonNullable<Json>
          dedupe_score?: number | null
          dedupe_status?: string
          description?: string | null
          disappeared_at?: string | null
          district?: string | null
          features?: NonNullable<Json>
          first_seen_at?: string
          floor?: number | null
          furnished?: boolean | null
          id?: string
          identity_hash?: string | null
          image_url?: string | null
          images?: Json | null
          import_provider?: string | null
          initial_price?: number | null
          is_private?: boolean | null
          last_import_run_id?: string | null
          last_seen_at?: string
          latitude?: number | null
          longitude?: number | null
          market_entity_id?: string | null
          neighborhood?: string | null
          normalized_address?: string | null
          normalized_city?: string | null
          normalized_county?: string | null
          normalized_district?: string | null
          normalized_neighborhood?: string | null
          parking?: boolean | null
          period?: string | null
          price?: number | null
          price_changes?: number
          price_per_sqm?: number | null
          property_type?: string | null
          publisher_type?: string | null
          raw_data?: NonNullable<Json>
          rooms?: number | null
          sector?: string | null
          source: string
          source_listing_id?: string | null
          status?: string
          status_changes?: number
          title?: string | null
          total_area?: number | null
          total_floors?: number | null
          transaction_type?: string | null
          updated_at?: string
          url?: string | null
          usable_area?: number | null
        }
        Update: {
          address?: string | null
          balcony?: boolean | null
          bathrooms?: number | null
          city?: string | null
          condition?: string | null
          construction_year?: number | null
          county?: string | null
          created_at?: string
          currency?: string | null
          dedupe_reasons?: NonNullable<Json>
          dedupe_score?: number | null
          dedupe_status?: string
          description?: string | null
          disappeared_at?: string | null
          district?: string | null
          features?: NonNullable<Json>
          first_seen_at?: string
          floor?: number | null
          furnished?: boolean | null
          id?: string
          identity_hash?: string | null
          image_url?: string | null
          images?: Json | null
          import_provider?: string | null
          initial_price?: number | null
          is_private?: boolean | null
          last_import_run_id?: string | null
          last_seen_at?: string
          latitude?: number | null
          longitude?: number | null
          market_entity_id?: string | null
          neighborhood?: string | null
          normalized_address?: string | null
          normalized_city?: string | null
          normalized_county?: string | null
          normalized_district?: string | null
          normalized_neighborhood?: string | null
          parking?: boolean | null
          period?: string | null
          price?: number | null
          price_changes?: number
          price_per_sqm?: number | null
          property_type?: string | null
          publisher_type?: string | null
          raw_data?: NonNullable<Json>
          rooms?: number | null
          sector?: string | null
          source?: string
          source_listing_id?: string | null
          status?: string
          status_changes?: number
          title?: string | null
          total_area?: number | null
          total_floors?: number | null
          transaction_type?: string | null
          updated_at?: string
          url?: string | null
          usable_area?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "market_listings_market_entity_id_fkey"
            columns: ["market_entity_id"]
            isOneToOne: false
            referencedRelation: "market_entities"
            referencedColumns: ["id"]
          },
        ]
      }
      market_price_indices: {
        Row: {
          base_label: string | null
          created_at: string
          dataset: string
          id: string
          import_run_id: string | null
          index_value: number
          period_quarter: number
          period_year: number
          published_at: string | null
          region: string
          series: string
          source: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_label?: string | null
          created_at?: string
          dataset: string
          id?: string
          import_run_id?: string | null
          index_value: number
          period_quarter: number
          period_year: number
          published_at?: string | null
          region?: string
          series: string
          source?: string
          unit: string
          updated_at?: string
        }
        Update: {
          base_label?: string | null
          created_at?: string
          dataset?: string
          id?: string
          import_run_id?: string | null
          index_value?: number
          period_quarter?: number
          period_year?: number
          published_at?: string | null
          region?: string
          series?: string
          source?: string
          unit?: string
          updated_at?: string
        }
        Relationships: []
      }
      market_query_sources: {
        Row: {
          answered_count: number
          base_url: string
          created_at: string
          empty_count: number
          enabled: boolean
          error_count: number
          key: string
          label: string
          last_outcome: string | null
          last_query_at: string | null
          notes: string | null
          price_band_percent: number
          radius_km: number
          timeout_count: number
          timeout_ms: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answered_count?: number
          base_url: string
          created_at?: string
          empty_count?: number
          enabled?: boolean
          error_count?: number
          key: string
          label: string
          last_outcome?: string | null
          last_query_at?: string | null
          notes?: string | null
          price_band_percent?: number
          radius_km?: number
          timeout_count?: number
          timeout_ms?: number
          updated_at?: string
        }
        Update: {
          answered_count?: number
          base_url?: string
          created_at?: string
          empty_count?: number
          enabled?: boolean
          error_count?: number
          key?: string
          label?: string
          last_outcome?: string | null
          last_query_at?: string | null
          notes?: string | null
          price_band_percent?: number
          radius_km?: number
          timeout_count?: number
          timeout_ms?: number
          updated_at?: string
        }
        Relationships: []
      }
      market_source_state: {
        Row: {
          attempts: number
          auto_sync: boolean
          created_at: string
          last_error: string | null
          last_run_id: string | null
          last_success_at: string | null
          last_sync_at: string | null
          running_since: string | null
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          auto_sync?: boolean
          created_at?: string
          last_error?: string | null
          last_run_id?: string | null
          last_success_at?: string | null
          last_sync_at?: string | null
          running_since?: string | null
          source: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          auto_sync?: boolean
          created_at?: string
          last_error?: string | null
          last_run_id?: string | null
          last_success_at?: string | null
          last_sync_at?: string | null
          running_since?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      marketing_drafts: {
        Row: {
          applied_at: string | null
          applied_by: string | null
          body: string
          channel: string
          content_type: string
          context_hash: string
          context_snapshot: NonNullable<Json>
          context_version: string
          created_at: string
          created_by: string
          cta: string | null
          hashtags: NonNullable<Json>
          id: string
          length: string
          missing_data: NonNullable<Json>
          model: string | null
          organization_id: string
          property_id: string
          provider: string | null
          short_variants: NonNullable<Json>
          source: string
          title: string | null
          tone: string
          updated_at: string
          validation_issues: NonNullable<Json>
          validation_status: string
          version: number
          workflow_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          applied_by?: string | null
          body: string
          channel: string
          content_type: string
          context_hash: string
          context_snapshot?: NonNullable<Json>
          context_version: string
          created_at?: string
          created_by: string
          cta?: string | null
          hashtags?: NonNullable<Json>
          id?: string
          length: string
          missing_data?: NonNullable<Json>
          model?: string | null
          organization_id: string
          property_id: string
          provider?: string | null
          short_variants?: NonNullable<Json>
          source?: string
          title?: string | null
          tone: string
          updated_at?: string
          validation_issues?: NonNullable<Json>
          validation_status?: string
          version: number
          workflow_run_id?: string | null
        }
        Update: {
          applied_at?: string | null
          applied_by?: string | null
          body?: string
          channel?: string
          content_type?: string
          context_hash?: string
          context_snapshot?: NonNullable<Json>
          context_version?: string
          created_at?: string
          created_by?: string
          cta?: string | null
          hashtags?: NonNullable<Json>
          id?: string
          length?: string
          missing_data?: NonNullable<Json>
          model?: string | null
          organization_id?: string
          property_id?: string
          provider?: string | null
          short_variants?: NonNullable<Json>
          source?: string
          title?: string | null
          tone?: string
          updated_at?: string
          validation_issues?: NonNullable<Json>
          validation_status?: string
          version?: number
          workflow_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketing_drafts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_drafts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_drafts_workflow_run_id_fkey"
            columns: ["workflow_run_id"]
            isOneToOne: false
            referencedRelation: "ai_workflow_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_connections: {
        Row: {
          connected_at: string
          connected_by: string | null
          default_page_id: string | null
          disconnected_at: string | null
          id: string
          meta_user_id: string | null
          organization_id: string
          status: string
          token_expires_at: string | null
          updated_at: string
          user_token_enc: string | null
        }
        ComputedFields: never
        Insert: {
          connected_at?: string
          connected_by?: string | null
          default_page_id?: string | null
          disconnected_at?: string | null
          id?: string
          meta_user_id?: string | null
          organization_id: string
          status?: string
          token_expires_at?: string | null
          updated_at?: string
          user_token_enc?: string | null
        }
        Update: {
          connected_at?: string
          connected_by?: string | null
          default_page_id?: string | null
          disconnected_at?: string | null
          id?: string
          meta_user_id?: string | null
          organization_id?: string
          status?: string
          token_expires_at?: string | null
          updated_at?: string
          user_token_enc?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meta_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_data_deletion_requests: {
        Row: {
          completed_at: string | null
          confirmation_code: string
          created_at: string
          meta_user_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          confirmation_code: string
          created_at?: string
          meta_user_id: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          confirmation_code?: string
          created_at?: string
          meta_user_id?: string
          status?: string
        }
        Relationships: []
      }
      meta_instagram_accounts: {
        Row: {
          created_at: string
          id: string
          ig_user_id: string
          organization_id: string
          page_row_id: string
          picture_url: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ig_user_id: string
          organization_id: string
          page_row_id: string
          picture_url?: string | null
          username?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          ig_user_id?: string
          organization_id?: string
          page_row_id?: string
          picture_url?: string | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meta_instagram_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_instagram_accounts_page_row_id_fkey"
            columns: ["page_row_id"]
            isOneToOne: false
            referencedRelation: "meta_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_pages: {
        Row: {
          connection_id: string
          created_at: string
          id: string
          name: string
          organization_id: string
          page_id: string
          page_token_enc: string | null
          picture_url: string | null
          tasks: string[]
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          created_at?: string
          id?: string
          name: string
          organization_id: string
          page_id: string
          page_token_enc?: string | null
          picture_url?: string | null
          tasks?: string[]
        }
        Update: {
          connection_id?: string
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          page_id?: string
          page_token_enc?: string | null
          picture_url?: string | null
          tasks?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "meta_pages_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "meta_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_pages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_posts: {
        Row: {
          container_id: string | null
          created_at: string
          error: string | null
          error_code: number | null
          error_message_raw: string | null
          id: string
          kind: string
          music_track_id: string | null
          organization_id: string
          page_id: string
          page_name: string | null
          permalink_url: string | null
          platform: string
          post_id: string | null
          posted_by: string | null
          processing_until: string | null
          property_id: string
          published_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          container_id?: string | null
          created_at?: string
          error?: string | null
          error_code?: number | null
          error_message_raw?: string | null
          id?: string
          kind: string
          music_track_id?: string | null
          organization_id: string
          page_id: string
          page_name?: string | null
          permalink_url?: string | null
          platform?: string
          post_id?: string | null
          posted_by?: string | null
          processing_until?: string | null
          property_id: string
          published_at?: string | null
          status?: string
        }
        Update: {
          container_id?: string | null
          created_at?: string
          error?: string | null
          error_code?: number | null
          error_message_raw?: string | null
          id?: string
          kind?: string
          music_track_id?: string | null
          organization_id?: string
          page_id?: string
          page_name?: string | null
          permalink_url?: string | null
          platform?: string
          post_id?: string | null
          posted_by?: string | null
          processing_until?: string | null
          property_id?: string
          published_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_posts_music_track_id_fkey"
            columns: ["music_track_id"]
            isOneToOne: false
            referencedRelation: "video_music_tracks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_posts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meta_posts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      mobile_sign_in_handoffs: {
        Row: {
          attempts: number
          challenge: string
          created_at: string
          expires_at: string
          id: string
          link_hash: string
          session_cipher: string
          short_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          challenge: string
          created_at?: string
          expires_at: string
          id?: string
          link_hash: string
          session_cipher: string
          short_hash: string
          user_id: string
        }
        Update: {
          attempts?: number
          challenge?: string
          created_at?: string
          expires_at?: string
          id?: string
          link_hash?: string
          session_cipher?: string
          short_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      mobile_sign_in_step_counts: {
        Row: {
          bucket: string
          expires_at: string
          hits: number
        }
        ComputedFields: never
        Insert: {
          bucket: string
          expires_at: string
          hits?: number
        }
        Update: {
          bucket?: string
          expires_at?: string
          hits?: number
        }
        Relationships: []
      }
      mva_initial_syncs: {
        Row: {
          attempts: number
          claim_token: string | null
          created_at: string
          credential_hash: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          organization_id: string
          page: number
          pending_property_ids: string[]
          phase: string
          remote_listings: NonNullable<Json>
          remote_total: number | null
          requested_by: string
          withdrawal_cursor: number
          withdrawn: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claim_token?: string | null
          created_at?: string
          credential_hash: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          organization_id: string
          page?: number
          pending_property_ids?: string[]
          phase?: string
          remote_listings?: NonNullable<Json>
          remote_total?: number | null
          requested_by: string
          withdrawal_cursor?: number
          withdrawn?: number
        }
        Update: {
          attempts?: number
          claim_token?: string | null
          created_at?: string
          credential_hash?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          organization_id?: string
          page?: number
          pending_property_ids?: string[]
          phase?: string
          remote_listings?: NonNullable<Json>
          remote_total?: number | null
          requested_by?: string
          withdrawal_cursor?: number
          withdrawn?: number
        }
        Relationships: [
          {
            foreignKeyName: "mva_initial_syncs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      mva_lead_tokens: {
        Row: {
          claim_token: string | null
          credential_hash: string | null
          delivered_at: string | null
          issued_at: string | null
          locked_until: string | null
          organization_id: string
          token_hash: string | null
        }
        ComputedFields: never
        Insert: {
          claim_token?: string | null
          credential_hash?: string | null
          delivered_at?: string | null
          issued_at?: string | null
          locked_until?: string | null
          organization_id: string
          token_hash?: string | null
        }
        Update: {
          claim_token?: string | null
          credential_hash?: string | null
          delivered_at?: string | null
          issued_at?: string | null
          locked_until?: string | null
          organization_id?: string
          token_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mva_lead_tokens_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      neutral_offer_links: {
        Row: {
          code: string
          created_at: string
          created_by: string
          id: string
          organization_id: string
          property_id: string
          revoked_at: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by: string
          id?: string
          organization_id: string
          property_id: string
          revoked_at?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string
          id?: string
          organization_id?: string
          property_id?: string
          revoked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "neutral_offer_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "neutral_offer_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "neutral_offer_links_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          created_by: string | null
          id: string
          link: string | null
          organization_id: string | null
          portal_error_key: string | null
          portal_key: string | null
          portal_property_id: string | null
          read_at: string | null
          resolved_at: string | null
          title: string
          type: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link?: string | null
          organization_id?: string | null
          portal_error_key?: string | null
          portal_key?: string | null
          portal_property_id?: string | null
          read_at?: string | null
          resolved_at?: string | null
          title: string
          type?: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          link?: string | null
          organization_id?: string | null
          portal_error_key?: string | null
          portal_key?: string | null
          portal_property_id?: string | null
          read_at?: string | null
          resolved_at?: string | null
          title?: string
          type?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ofera_api_logs: {
        Row: {
          body_status: number | null
          created_at: string
          http_status: number | null
          id: string
          log_track_id: string | null
          message: string
          organization_id: string | null
          path: string
          raw_response: string | null
          success: boolean
        }
        ComputedFields: never
        Insert: {
          body_status?: number | null
          created_at?: string
          http_status?: number | null
          id?: string
          log_track_id?: string | null
          message: string
          organization_id?: string | null
          path: string
          raw_response?: string | null
          success: boolean
        }
        Update: {
          body_status?: number | null
          created_at?: string
          http_status?: number | null
          id?: string
          log_track_id?: string | null
          message?: string
          organization_id?: string | null
          path?: string
          raw_response?: string | null
          success?: boolean
        }
        Relationships: []
      }
      ofera_categories: {
        Row: {
          active: boolean
          code: string
          depth: number
          id: number
          name: string
          parameters: NonNullable<Json>
          parent_id: number | null
          path_url: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          depth: number
          id: number
          name: string
          parameters: NonNullable<Json>
          parent_id?: number | null
          path_url: string
          synced_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          depth?: number
          id?: number
          name?: string
          parameters?: NonNullable<Json>
          parent_id?: number | null
          path_url?: string
          synced_at?: string
        }
        Relationships: []
      }
      ofera_cities: {
        Row: {
          active: boolean
          county_id: number
          id: number
          name: string
          name_normalized: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          county_id: number
          id: number
          name: string
          name_normalized: string
          synced_at?: string
        }
        Update: {
          active?: boolean
          county_id?: number
          id?: number
          name?: string
          name_normalized?: string
          synced_at?: string
        }
        Relationships: []
      }
      ofera_counties: {
        Row: {
          active: boolean
          id: number
          name: string
          name_normalized: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          id: number
          name: string
          name_normalized: string
          synced_at?: string
        }
        Update: {
          active?: boolean
          id?: number
          name?: string
          name_normalized?: string
          synced_at?: string
        }
        Relationships: []
      }
      ofera_listings: {
        Row: {
          external_id: string
          id: string
          images_fingerprint: string | null
          last_log_track_id: string | null
          last_message: string | null
          ofera_id: number | null
          organization_id: string
          property_id: string
          public_url: string | null
          status: string
          transaction: string
          updated_at: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          external_id: string
          id?: string
          images_fingerprint?: string | null
          last_log_track_id?: string | null
          last_message?: string | null
          ofera_id?: number | null
          organization_id: string
          property_id: string
          public_url?: string | null
          status?: string
          transaction: string
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          external_id?: string
          id?: string
          images_fingerprint?: string | null
          last_log_track_id?: string | null
          last_message?: string | null
          ofera_id?: number | null
          organization_id?: string
          property_id?: string
          public_url?: string | null
          status?: string
          transaction?: string
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: []
      }
      ofera_nomenclature_syncs: {
        Row: {
          changes: Json | null
          cities_count: number | null
          cities_hash: string | null
          counts: Json | null
          error_message: string | null
          id: string
          raw_categories: Json | null
          raw_counties: Json | null
          raw_zones: Json | null
          success: boolean
          synced_at: string
          synced_by: string | null
        }
        ComputedFields: never
        Insert: {
          changes?: Json | null
          cities_count?: number | null
          cities_hash?: string | null
          counts?: Json | null
          error_message?: string | null
          id?: string
          raw_categories?: Json | null
          raw_counties?: Json | null
          raw_zones?: Json | null
          success: boolean
          synced_at?: string
          synced_by?: string | null
        }
        Update: {
          changes?: Json | null
          cities_count?: number | null
          cities_hash?: string | null
          counts?: Json | null
          error_message?: string | null
          id?: string
          raw_categories?: Json | null
          raw_counties?: Json | null
          raw_zones?: Json | null
          success?: boolean
          synced_at?: string
          synced_by?: string | null
        }
        Relationships: []
      }
      ofera_partner_auth: {
        Row: {
          expires_at: string | null
          lock_owner: string | null
          lock_until: string | null
          revision: string | null
          scope: string | null
          singleton: boolean
          token_encrypted: string | null
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          lock_owner?: string | null
          lock_until?: string | null
          revision?: string | null
          scope?: string | null
          singleton?: boolean
          token_encrypted?: string | null
        }
        Update: {
          expires_at?: string | null
          lock_owner?: string | null
          lock_until?: string | null
          revision?: string | null
          scope?: string | null
          singleton?: boolean
          token_encrypted?: string | null
        }
        Relationships: []
      }
      ofera_zones: {
        Row: {
          active: boolean
          city_id: number
          id: number
          name: string
          name_normalized: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          city_id: number
          id: number
          name: string
          name_normalized: string
          synced_at?: string
        }
        Update: {
          active?: boolean
          city_id?: number
          id?: number
          name?: string
          name_normalized?: string
          synced_at?: string
        }
        Relationships: []
      }
      offer_client_deliveries: {
        Row: {
          activity_id: string | null
          agent_id: string
          channel: string
          contact_id: string | null
          created_at: string
          id: string
          lead_id: string | null
          organization_id: string
          property_id: string
          recipient: string | null
          sent_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          activity_id?: string | null
          agent_id: string
          channel: string
          contact_id?: string | null
          created_at?: string
          id: string
          lead_id?: string | null
          organization_id: string
          property_id: string
          recipient?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          activity_id?: string | null
          agent_id?: string
          channel?: string
          contact_id?: string | null
          created_at?: string
          id?: string
          lead_id?: string | null
          organization_id?: string
          property_id?: string
          recipient?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "offer_client_deliveries_activity_id_fkey"
            columns: ["activity_id"]
            isOneToOne: false
            referencedRelation: "activities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_client_deliveries_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_client_deliveries_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_client_deliveries_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_client_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "offer_client_deliveries_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_guide_progress: {
        Row: {
          completed_at: string | null
          first_seen_at: string
          guide_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          first_seen_at?: string
          guide_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          first_seen_at?: string
          guide_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_guide_progress_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_guide_settings: {
        Row: {
          auto_start: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_start?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_start?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_guide_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_ai_features: {
        Row: {
          enabled: boolean
          feature_key: string
          id: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          feature_key: string
          id?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          feature_key?: string
          id?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_ai_features_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_bank_accounts: {
        Row: {
          bank_name: string | null
          created_at: string
          iban: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          bank_name?: string | null
          created_at?: string
          iban?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          bank_name?: string | null
          created_at?: string
          iban?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_bank_accounts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          acp_calibration_enabled: boolean
          acp_calibration_min_sample_size: number
          ai_bonus_credits: number
          ai_enabled: boolean
          ai_media_enhance_limit: number
          ai_media_image_limit: number
          ai_media_video_limit: number
          archived_at: string | null
          archived_by: string | null
          city: string | null
          collab_default_commission_percent: number | null
          collaboration_auto_enabled: boolean
          collaboration_enabled: boolean
          commission_vat: string | null
          company_change_notice: string | null
          company_inactive_since: string | null
          company_status: string | null
          company_sync_attempted_at: string | null
          company_vat_payer: boolean | null
          company_verified_at: string | null
          contract_inventory_defaults: NonNullable<Json>
          county: string | null
          created_at: string
          created_by: string | null
          created_by_superadmin: boolean
          cui: string | null
          default_commission_rent: string | null
          default_commission_sale: string | null
          demo_seed_version: string | null
          demo_seeded_at: string | null
          email: string | null
          facebook_catalog_agents_enabled: boolean
          id: string
          is_demo: boolean
          is_trial: boolean
          legacy_price_plan: string | null
          legal_name: string | null
          legal_representative: string | null
          legal_representative_title: string | null
          logo_path: string | null
          logo_url: string | null
          material_accent_color: string
          material_address: string | null
          material_email: string | null
          material_phone: string | null
          material_show_habitoo: boolean
          material_website: string | null
          max_properties: number
          max_users: number
          name: string
          phone: string | null
          plan: string
          postal_code: string | null
          property_sheet_template: string
          public_description: string | null
          public_hidden_by_admin: boolean
          public_partner_enabled: boolean
          public_profile_enabled: boolean
          public_slug: string | null
          registered_address: string | null
          registered_city: string | null
          registered_county: string | null
          registered_seat: string | null
          review_demo: boolean
          review_demo_partner_of: string | null
          slug: string
          status: Database["public"]["Enums"]["org_status"]
          storia_auto_republish: boolean
          subscription_expired_email_for: string | null
          subscription_expired_notice_for: string | null
          subscription_expires_at: string | null
          subscription_grace_notified_at: string | null
          subscription_grace_until: string | null
          subscription_started_at: string | null
          subscription_term: string | null
          suspended_reason: string | null
          trade_registry_number: string | null
          updated_at: string
          updated_by: string | null
          watermark_enabled: boolean
          watermark_margin_percent: number
          watermark_opacity_percent: number
          watermark_position: string
          watermark_scale_percent: number
          public_partner_current_access: boolean | null
          public_partner_eligible: boolean | null
        }
        ComputedFields:
          | "public_partner_current_access"
          | "public_partner_eligible"
        Insert: {
          acp_calibration_enabled?: boolean
          acp_calibration_min_sample_size?: number
          ai_bonus_credits?: number
          ai_enabled?: boolean
          ai_media_enhance_limit?: number
          ai_media_image_limit?: number
          ai_media_video_limit?: number
          archived_at?: string | null
          archived_by?: string | null
          city?: string | null
          collab_default_commission_percent?: number | null
          collaboration_auto_enabled?: boolean
          collaboration_enabled?: boolean
          commission_vat?: string | null
          company_change_notice?: string | null
          company_inactive_since?: string | null
          company_status?: string | null
          company_sync_attempted_at?: string | null
          company_vat_payer?: boolean | null
          company_verified_at?: string | null
          contract_inventory_defaults?: NonNullable<Json>
          county?: string | null
          created_at?: string
          created_by?: string | null
          created_by_superadmin?: boolean
          cui?: string | null
          default_commission_rent?: string | null
          default_commission_sale?: string | null
          demo_seed_version?: string | null
          demo_seeded_at?: string | null
          email?: string | null
          facebook_catalog_agents_enabled?: boolean
          id?: string
          is_demo?: boolean
          is_trial?: boolean
          legacy_price_plan?: string | null
          legal_name?: string | null
          legal_representative?: string | null
          legal_representative_title?: string | null
          logo_path?: string | null
          logo_url?: string | null
          material_accent_color?: string
          material_address?: string | null
          material_email?: string | null
          material_phone?: string | null
          material_show_habitoo?: boolean
          material_website?: string | null
          max_properties?: number
          max_users?: number
          name: string
          phone?: string | null
          plan?: string
          postal_code?: string | null
          property_sheet_template?: string
          public_description?: string | null
          public_hidden_by_admin?: boolean
          public_partner_enabled?: boolean
          public_profile_enabled?: boolean
          public_slug?: string | null
          registered_address?: string | null
          registered_city?: string | null
          registered_county?: string | null
          registered_seat?: string | null
          review_demo?: boolean
          review_demo_partner_of?: string | null
          slug: string
          status?: Database["public"]["Enums"]["org_status"]
          storia_auto_republish?: boolean
          subscription_expired_email_for?: string | null
          subscription_expired_notice_for?: string | null
          subscription_expires_at?: string | null
          subscription_grace_notified_at?: string | null
          subscription_grace_until?: string | null
          subscription_started_at?: string | null
          subscription_term?: string | null
          suspended_reason?: string | null
          trade_registry_number?: string | null
          updated_at?: string
          updated_by?: string | null
          watermark_enabled?: boolean
          watermark_margin_percent?: number
          watermark_opacity_percent?: number
          watermark_position?: string
          watermark_scale_percent?: number
        }
        Update: {
          acp_calibration_enabled?: boolean
          acp_calibration_min_sample_size?: number
          ai_bonus_credits?: number
          ai_enabled?: boolean
          ai_media_enhance_limit?: number
          ai_media_image_limit?: number
          ai_media_video_limit?: number
          archived_at?: string | null
          archived_by?: string | null
          city?: string | null
          collab_default_commission_percent?: number | null
          collaboration_auto_enabled?: boolean
          collaboration_enabled?: boolean
          commission_vat?: string | null
          company_change_notice?: string | null
          company_inactive_since?: string | null
          company_status?: string | null
          company_sync_attempted_at?: string | null
          company_vat_payer?: boolean | null
          company_verified_at?: string | null
          contract_inventory_defaults?: NonNullable<Json>
          county?: string | null
          created_at?: string
          created_by?: string | null
          created_by_superadmin?: boolean
          cui?: string | null
          default_commission_rent?: string | null
          default_commission_sale?: string | null
          demo_seed_version?: string | null
          demo_seeded_at?: string | null
          email?: string | null
          facebook_catalog_agents_enabled?: boolean
          id?: string
          is_demo?: boolean
          is_trial?: boolean
          legacy_price_plan?: string | null
          legal_name?: string | null
          legal_representative?: string | null
          legal_representative_title?: string | null
          logo_path?: string | null
          logo_url?: string | null
          material_accent_color?: string
          material_address?: string | null
          material_email?: string | null
          material_phone?: string | null
          material_show_habitoo?: boolean
          material_website?: string | null
          max_properties?: number
          max_users?: number
          name?: string
          phone?: string | null
          plan?: string
          postal_code?: string | null
          property_sheet_template?: string
          public_description?: string | null
          public_hidden_by_admin?: boolean
          public_partner_enabled?: boolean
          public_profile_enabled?: boolean
          public_slug?: string | null
          registered_address?: string | null
          registered_city?: string | null
          registered_county?: string | null
          registered_seat?: string | null
          review_demo?: boolean
          review_demo_partner_of?: string | null
          slug?: string
          status?: Database["public"]["Enums"]["org_status"]
          storia_auto_republish?: boolean
          subscription_expired_email_for?: string | null
          subscription_expired_notice_for?: string | null
          subscription_expires_at?: string | null
          subscription_grace_notified_at?: string | null
          subscription_grace_until?: string | null
          subscription_started_at?: string | null
          subscription_term?: string | null
          suspended_reason?: string | null
          trade_registry_number?: string | null
          updated_at?: string
          updated_by?: string | null
          watermark_enabled?: boolean
          watermark_margin_percent?: number
          watermark_opacity_percent?: number
          watermark_position?: string
          watermark_scale_percent?: number
        }
        Relationships: [
          {
            foreignKeyName: "organizations_review_demo_partner_of_fkey"
            columns: ["review_demo_partner_of"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_campaigns: {
        Row: {
          body_text: string
          completed_at: string | null
          consecutive_failures: number
          created_at: string
          created_by: string
          daily_limit: number
          delay_seconds: number
          footer_text: string
          id: string
          last_error: string | null
          last_sent_at: string | null
          list_id: string
          name: string
          paused_reason: string | null
          sender_name: string
          started_at: string | null
          status: Database["public"]["Enums"]["outreach_campaign_status"]
          subject: string
          updated_at: string
          weekdays_only: boolean
          window_end: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          body_text: string
          completed_at?: string | null
          consecutive_failures?: number
          created_at?: string
          created_by?: string
          daily_limit?: number
          delay_seconds?: number
          footer_text: string
          id?: string
          last_error?: string | null
          last_sent_at?: string | null
          list_id: string
          name: string
          paused_reason?: string | null
          sender_name?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["outreach_campaign_status"]
          subject: string
          updated_at?: string
          weekdays_only?: boolean
          window_end?: string
          window_start?: string
        }
        Update: {
          body_text?: string
          completed_at?: string | null
          consecutive_failures?: number
          created_at?: string
          created_by?: string
          daily_limit?: number
          delay_seconds?: number
          footer_text?: string
          id?: string
          last_error?: string | null
          last_sent_at?: string | null
          list_id?: string
          name?: string
          paused_reason?: string | null
          sender_name?: string
          started_at?: string | null
          status?: Database["public"]["Enums"]["outreach_campaign_status"]
          subject?: string
          updated_at?: string
          weekdays_only?: boolean
          window_end?: string
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "outreach_campaigns_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "outreach_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_lists: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      outreach_recipients: {
        Row: {
          address_type: string | null
          agency_name: string | null
          campaign_id: string | null
          city: string | null
          created_at: string
          email: string
          error: string | null
          id: string
          list_id: string
          phone: string | null
          region: string | null
          send_claimed_at: string | null
          sent_at: string | null
          source_url: string | null
          status: Database["public"]["Enums"]["outreach_status"]
          unsubscribe_token: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          address_type?: string | null
          agency_name?: string | null
          campaign_id?: string | null
          city?: string | null
          created_at?: string
          email: string
          error?: string | null
          id?: string
          list_id: string
          phone?: string | null
          region?: string | null
          send_claimed_at?: string | null
          sent_at?: string | null
          source_url?: string | null
          status?: Database["public"]["Enums"]["outreach_status"]
          unsubscribe_token?: string
          website?: string | null
        }
        Update: {
          address_type?: string | null
          agency_name?: string | null
          campaign_id?: string | null
          city?: string | null
          created_at?: string
          email?: string
          error?: string | null
          id?: string
          list_id?: string
          phone?: string | null
          region?: string | null
          send_claimed_at?: string | null
          sent_at?: string | null
          source_url?: string | null
          status?: Database["public"]["Enums"]["outreach_status"]
          unsubscribe_token?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outreach_recipients_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "outreach_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outreach_recipients_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "outreach_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      outreach_suppressions: {
        Row: {
          created_at: string
          email: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          reason?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          reason?: string | null
        }
        Relationships: []
      }
      outreach_unsubscribe_hits: {
        Row: {
          bucket: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
        }
        Update: {
          bucket?: string
          created_at?: string
        }
        Relationships: []
      }
      owner_report_settings: {
        Row: {
          auto_send: boolean
          enabled: boolean
          organization_id: string
          property_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          auto_send?: boolean
          enabled?: boolean
          organization_id: string
          property_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          auto_send?: boolean
          enabled?: boolean
          organization_id?: string
          property_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "owner_report_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_report_settings_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_reports: {
        Row: {
          agent_id: string | null
          auto_send: boolean
          created_at: string
          data: NonNullable<Json>
          id: string
          is_ai: boolean
          narrative: Json | null
          organization_id: string
          owner_contact_id: string | null
          pdf_path: string | null
          property_id: string
          send_error: string | null
          sent_at: string | null
          sent_by: string | null
          sent_via: string | null
          short_text: string | null
          status: string
          updated_at: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          auto_send?: boolean
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          is_ai?: boolean
          narrative?: Json | null
          organization_id: string
          owner_contact_id?: string | null
          pdf_path?: string | null
          property_id: string
          send_error?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: string | null
          short_text?: string | null
          status?: string
          updated_at?: string
          week_end: string
          week_start: string
        }
        Update: {
          agent_id?: string | null
          auto_send?: boolean
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          is_ai?: boolean
          narrative?: Json | null
          organization_id?: string
          owner_contact_id?: string | null
          pdf_path?: string | null
          property_id?: string
          send_error?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_via?: string | null
          short_text?: string | null
          status?: string
          updated_at?: string
          week_end?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_reports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_reports_owner_contact_id_fkey"
            columns: ["owner_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_reports_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_api_agency_state: {
        Row: {
          activated_at: string | null
          active: boolean
          deactivated_at: string | null
          organization_id: string
          portal: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          active: boolean
          deactivated_at?: string | null
          organization_id: string
          portal: string
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          active?: boolean
          deactivated_at?: string | null
          organization_id?: string
          portal?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_agency_state_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      partner_api_agent_state: {
        Row: {
          agent_id: string
          content_hash: string
          organization_id: string
          payload: NonNullable<Json>
          portal: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          content_hash: string
          organization_id: string
          payload: NonNullable<Json>
          portal: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          content_hash?: string
          organization_id?: string
          payload?: NonNullable<Json>
          portal?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_agent_state_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      partner_api_development_state: {
        Row: {
          content_hash: string
          development_id: string
          organization_id: string
          payload: NonNullable<Json>
          portal: string
          updated_at: string
          visible: boolean
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          content_hash: string
          development_id: string
          organization_id: string
          payload: NonNullable<Json>
          portal: string
          updated_at?: string
          visible: boolean
          withdrawn_at?: string | null
        }
        Update: {
          content_hash?: string
          development_id?: string
          organization_id?: string
          payload?: NonNullable<Json>
          portal?: string
          updated_at?: string
          visible?: boolean
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_development_state_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      partner_api_events: {
        Row: {
          entity_id: string
          entity_type: string
          occurred_at: string
          organization_id: string
          portal: string
          seq: number
          type: string
        }
        ComputedFields: never
        Insert: {
          entity_id: string
          entity_type: string
          occurred_at?: string
          organization_id: string
          portal: string
          seq?: number
          type: string
        }
        Update: {
          entity_id?: string
          entity_type?: string
          occurred_at?: string
          organization_id?: string
          portal?: string
          seq?: number
          type?: string
        }
        Relationships: []
      }
      partner_api_idempotency: {
        Row: {
          created_at: string
          environment: string
          expires_at: string
          idempotency_key: string
          owner_id: string
          portal: string
          request_hash: string
          response_body: string | null
          response_headers: Json | null
          response_status: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          environment: string
          expires_at?: string
          idempotency_key: string
          owner_id: string
          portal: string
          request_hash: string
          response_body?: string | null
          response_headers?: Json | null
          response_status?: number | null
        }
        Update: {
          created_at?: string
          environment?: string
          expires_at?: string
          idempotency_key?: string
          owner_id?: string
          portal?: string
          request_hash?: string
          response_body?: string | null
          response_headers?: Json | null
          response_status?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_idempotency_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      partner_api_lead_receipts: {
        Row: {
          completed: boolean
          environment: string
          external_id: string
          last_email_notified_at: string | null
          lead_id: string | null
          leased_until: string | null
          message_id: string
          organization_id: string
          owner_id: string | null
          portal: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          environment: string
          external_id: string
          last_email_notified_at?: string | null
          lead_id?: string | null
          leased_until?: string | null
          message_id?: string
          organization_id: string
          owner_id?: string | null
          portal: string
        }
        Update: {
          completed?: boolean
          environment?: string
          external_id?: string
          last_email_notified_at?: string | null
          lead_id?: string | null
          leased_until?: string | null
          message_id?: string
          organization_id?: string
          owner_id?: string | null
          portal?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_lead_receipts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_api_lead_receipts_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      partner_api_listing_state: {
        Row: {
          agent_id: string | null
          content_hash: string
          development_id: string | null
          extras: Json | null
          first_visible_at: string
          organization_id: string
          payload: NonNullable<Json>
          portal: string
          property_id: string
          updated_at: string
          visible: boolean
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          content_hash: string
          development_id?: string | null
          extras?: Json | null
          first_visible_at?: string
          organization_id: string
          payload: NonNullable<Json>
          portal: string
          property_id: string
          updated_at?: string
          visible: boolean
          withdrawn_at?: string | null
        }
        Update: {
          agent_id?: string | null
          content_hash?: string
          development_id?: string | null
          extras?: Json | null
          first_visible_at?: string
          organization_id?: string
          payload?: NonNullable<Json>
          portal?: string
          property_id?: string
          updated_at?: string
          visible?: boolean
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_listing_state_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      partner_api_publications: {
        Row: {
          environment: string
          occurred_at: string
          organization_id: string
          portal: string
          portal_listing_id: string | null
          property_id: string
          reasons: NonNullable<Json>
          received_at: string
          status: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          environment: string
          occurred_at: string
          organization_id: string
          portal: string
          portal_listing_id?: string | null
          property_id: string
          reasons?: NonNullable<Json>
          received_at?: string
          status: string
          url?: string | null
        }
        Update: {
          environment?: string
          occurred_at?: string
          organization_id?: string
          portal?: string
          portal_listing_id?: string | null
          property_id?: string
          reasons?: NonNullable<Json>
          received_at?: string
          status?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_publications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_api_publications_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "partner_api_publications_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_api_rate_windows: {
        Row: {
          key_id: string
          request_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          key_id: string
          request_count?: number
          window_start: string
        }
        Update: {
          key_id?: string
          request_count?: number
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_rate_windows_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "portal_index_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_api_request_logs: {
        Row: {
          created_at: string
          duration_ms: number
          id: string
          key_prefix: string | null
          method: string
          path: string
          portal: string | null
          rate_check_failed: boolean
          request_id: string
          status: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms: number
          id?: string
          key_prefix?: string | null
          method: string
          path: string
          portal?: string | null
          rate_check_failed?: boolean
          request_id: string
          status: number
        }
        Update: {
          created_at?: string
          duration_ms?: number
          id?: string
          key_prefix?: string | null
          method?: string
          path?: string
          portal?: string | null
          rate_check_failed?: boolean
          request_id?: string
          status?: number
        }
        Relationships: []
      }
      partner_api_sandbox_data: {
        Row: {
          created_at: string
          expires_at: string
          external_id: string
          id: string
          kind: string
          payload: NonNullable<Json>
          portal: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          external_id: string
          id?: string
          kind: string
          payload: NonNullable<Json>
          portal: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          external_id?: string
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          portal?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_sandbox_data_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      partner_api_sandbox_templates: {
        Row: {
          extras: Json | null
          id: string
          kind: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          extras?: Json | null
          id: string
          kind: string
          payload: NonNullable<Json>
        }
        Update: {
          extras?: Json | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
        }
        Relationships: []
      }
      partner_api_statistics: {
        Row: {
          contacts: number
          date: string
          environment: string
          favorites: number
          organization_id: string
          portal: string
          property_id: string
          updated_at: string
          views: number
        }
        ComputedFields: never
        Insert: {
          contacts?: number
          date: string
          environment: string
          favorites?: number
          organization_id: string
          portal: string
          property_id: string
          updated_at?: string
          views?: number
        }
        Update: {
          contacts?: number
          date?: string
          environment?: string
          favorites?: number
          organization_id?: string
          portal?: string
          property_id?: string
          updated_at?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_statistics_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partner_api_statistics_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
          {
            foreignKeyName: "partner_api_statistics_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_api_sync_lease: {
        Row: {
          expires_at: string
          holder: string | null
          id: number
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          holder?: string | null
          id: number
        }
        Update: {
          expires_at?: string
          holder?: string | null
          id?: number
        }
        Relationships: []
      }
      partner_api_sync_progress: {
        Row: {
          alerted_at: string | null
          first_seen_at: string
          last_complete_at: string | null
          listings: number
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string | null
          first_seen_at?: string
          last_complete_at?: string | null
          listings?: number
          organization_id: string
        }
        Update: {
          alerted_at?: string | null
          first_seen_at?: string
          last_complete_at?: string | null
          listings?: number
          organization_id?: string
        }
        Relationships: []
      }
      partner_api_sync_queue: {
        Row: {
          attempts: number
          cycle_version: number | null
          done: string[]
          last_error_at: string | null
          organization_id: string
          requested_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          cycle_version?: number | null
          done?: string[]
          last_error_at?: string | null
          organization_id: string
          requested_at?: string
          version?: number
        }
        Update: {
          attempts?: number
          cycle_version?: number | null
          done?: string[]
          last_error_at?: string | null
          organization_id?: string
          requested_at?: string
          version?: number
        }
        Relationships: []
      }
      partner_api_sync_withdrawal_holds: {
        Row: {
          first_seen_at: string
          organization_id: string
          portal: string
          seen_at: string
          withdrawals: number
        }
        ComputedFields: never
        Insert: {
          first_seen_at?: string
          organization_id: string
          portal: string
          seen_at?: string
          withdrawals?: number
        }
        Update: {
          first_seen_at?: string
          organization_id?: string
          portal?: string
          seen_at?: string
          withdrawals?: number
        }
        Relationships: []
      }
      partner_api_test_agencies: {
        Row: {
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          organization_id: string
        }
        Update: {
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_test_agencies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      partner_api_webhook_deliveries: {
        Row: {
          attempt: number
          cursor_id: number
          duration_ms: number
          environment: string
          error: string | null
          event: string
          http_status: number | null
          id: string
          occurred_at: string
          portal: string
          seq: number
        }
        ComputedFields: never
        Insert: {
          attempt: number
          cursor_id?: number
          duration_ms: number
          environment: string
          error?: string | null
          event: string
          http_status?: number | null
          id: string
          occurred_at?: string
          portal: string
          seq: number
        }
        Update: {
          attempt?: number
          cursor_id?: number
          duration_ms?: number
          environment?: string
          error?: string | null
          event?: string
          http_status?: number | null
          id?: string
          occurred_at?: string
          portal?: string
          seq?: number
        }
        Relationships: []
      }
      partner_api_webhook_queue: {
        Row: {
          attempt: number
          available_at: string
          created_at: string
          entity: string | null
          environment: string
          event: NonNullable<Json>
          generation: string
          id: string
          leased_until: string | null
          owner: string | null
          portal: string
          priority: number
          seq: number
          status: string
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          available_at?: string
          created_at?: string
          entity?: never
          environment: string
          event: NonNullable<Json>
          generation: string
          id?: string
          leased_until?: string | null
          owner?: string | null
          portal: string
          priority?: number
          seq: number
          status?: string
        }
        Update: {
          attempt?: number
          available_at?: string
          created_at?: string
          entity?: never
          environment?: string
          event?: NonNullable<Json>
          generation?: string
          id?: string
          leased_until?: string | null
          owner?: string | null
          portal?: string
          priority?: number
          seq?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_webhook_queue_portal_environment_fkey"
            columns: ["portal", "environment"]
            isOneToOne: false
            referencedRelation: "partner_api_webhooks"
            referencedColumns: ["portal", "environment"]
          },
        ]
      }
      partner_api_webhooks: {
        Row: {
          consecutive_failures: number
          environment: string
          events: string[]
          generation: string
          last_success_at: string | null
          portal: string
          secret_encrypted: string
          status: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          consecutive_failures?: number
          environment: string
          events?: string[]
          generation?: string
          last_success_at?: string | null
          portal: string
          secret_encrypted: string
          status?: string
          updated_at?: string
          url: string
        }
        Update: {
          consecutive_failures?: number
          environment?: string
          events?: string[]
          generation?: string
          last_success_at?: string | null
          portal?: string
          secret_encrypted?: string
          status?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "partner_api_webhooks_portal_fkey"
            columns: ["portal"]
            isOneToOne: false
            referencedRelation: "dynamic_feed_portals"
            referencedColumns: ["slug"]
          },
        ]
      }
      platform_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      portal_activation_requests: {
        Row: {
          consent_accepted_at: string | null
          consent_accepted_by: string | null
          consent_text: string | null
          created_at: string
          id: string
          note: string | null
          organization_id: string
          portal: string
          provider_notified_at: string | null
          provider_notify_error: string | null
          provider_notify_required: boolean
          rejection_reason: string | null
          requested_at: string
          requested_by: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          consent_accepted_at?: string | null
          consent_accepted_by?: string | null
          consent_text?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id: string
          portal: string
          provider_notified_at?: string | null
          provider_notify_error?: string | null
          provider_notify_required?: boolean
          rejection_reason?: string | null
          requested_at?: string
          requested_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          consent_accepted_at?: string | null
          consent_accepted_by?: string | null
          consent_text?: string | null
          created_at?: string
          id?: string
          note?: string | null
          organization_id?: string
          portal?: string
          provider_notified_at?: string | null
          provider_notify_error?: string | null
          provider_notify_required?: boolean
          rejection_reason?: string | null
          requested_at?: string
          requested_by?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_activation_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_agent_contacts: {
        Row: {
          created_at: string
          email: string | null
          id: string
          organization_id: string
          phone: string | null
          portal: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          organization_id: string
          phone?: string | null
          portal: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          organization_id?: string
          phone?: string | null
          portal?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_agent_contacts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_agent_links: {
        Row: {
          created_at: string
          external_account_id: string | null
          external_id: number
          external_key: string | null
          id: string
          last_error: string | null
          organization_id: string
          portal: string
          sent_fingerprint: string | null
          synced_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_account_id?: string | null
          external_id?: number
          external_key?: string | null
          id?: string
          last_error?: string | null
          organization_id: string
          portal: string
          sent_fingerprint?: string | null
          synced_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          external_account_id?: string | null
          external_id?: number
          external_key?: string | null
          id?: string
          last_error?: string | null
          organization_id?: string
          portal?: string
          sent_fingerprint?: string | null
          synced_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_agent_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_alert_reconcile_state: {
        Row: {
          cursor_id: string | null
          id: boolean
          last_run_at: string | null
          last_run_finished: boolean | null
          last_run_ms: number | null
          last_run_rows: number | null
          pass_finished_at: string | null
          pass_rows: number
          pass_started_at: string | null
        }
        ComputedFields: never
        Insert: {
          cursor_id?: string | null
          id?: boolean
          last_run_at?: string | null
          last_run_finished?: boolean | null
          last_run_ms?: number | null
          last_run_rows?: number | null
          pass_finished_at?: string | null
          pass_rows?: number
          pass_started_at?: string | null
        }
        Update: {
          cursor_id?: string | null
          id?: boolean
          last_run_at?: string | null
          last_run_finished?: boolean | null
          last_run_ms?: number | null
          last_run_rows?: number | null
          pass_finished_at?: string | null
          pass_rows?: number
          pass_started_at?: string | null
        }
        Relationships: []
      }
      portal_api_keys: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          key_hash: string
          key_prefix: string
          label: string
          last_used_at: string | null
          organization_id: string
          portal: string
          portal_connection_id: string | null
          request_count: number
          revoked_at: string | null
          revoked_by: string | null
          scopes: string[]
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash: string
          key_prefix: string
          label: string
          last_used_at?: string | null
          organization_id: string
          portal: string
          portal_connection_id?: string | null
          request_count?: number
          revoked_at?: string | null
          revoked_by?: string | null
          scopes?: string[]
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          key_hash?: string
          key_prefix?: string
          label?: string
          last_used_at?: string | null
          organization_id?: string
          portal?: string
          portal_connection_id?: string | null
          request_count?: number
          revoked_at?: string | null
          revoked_by?: string | null
          scopes?: string[]
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_api_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_api_keys_portal_connection_id_fkey"
            columns: ["portal_connection_id"]
            isOneToOne: false
            referencedRelation: "portal_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_bulk_items: {
        Row: {
          attempts: number
          created_at: string
          enabled: boolean
          finished_at: string | null
          id: string
          job_id: string
          locked_until: string | null
          max_attempts: number
          message: string | null
          next_attempt_at: string | null
          portal_key: string
          promoted: boolean | null
          property_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          enabled: boolean
          finished_at?: string | null
          id?: string
          job_id: string
          locked_until?: string | null
          max_attempts?: number
          message?: string | null
          next_attempt_at?: string | null
          portal_key: string
          promoted?: boolean | null
          property_id: string
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          enabled?: boolean
          finished_at?: string | null
          id?: string
          job_id?: string
          locked_until?: string | null
          max_attempts?: number
          message?: string | null
          next_attempt_at?: string | null
          portal_key?: string
          promoted?: boolean | null
          property_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_bulk_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "portal_bulk_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_bulk_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_bulk_jobs: {
        Row: {
          created_at: string
          done: number
          failed: number
          finished_at: string | null
          id: string
          lease_until: string | null
          lease_worker: string | null
          organization_id: string
          requested_by: string | null
          started_at: string | null
          status: string
          total: number
          worked_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          id?: string
          lease_until?: string | null
          lease_worker?: string | null
          organization_id: string
          requested_by?: string | null
          started_at?: string | null
          status?: string
          total?: number
          worked_at?: string | null
        }
        Update: {
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          id?: string
          lease_until?: string | null
          lease_worker?: string | null
          organization_id?: string
          requested_by?: string | null
          started_at?: string | null
          status?: string
          total?: number
          worked_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_bulk_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_bulk_jobs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_connections: {
        Row: {
          activated: boolean
          authentication_mode: string
          created_at: string
          created_by: string | null
          direction: string
          external_account_id: string | null
          id: string
          last_sync_at: string | null
          last_sync_error: string | null
          last_sync_status: string | null
          organization_id: string
          portal: string
          portal_credentials_encrypted: string | null
          settings: NonNullable<Json>
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          activated?: boolean
          authentication_mode?: string
          created_at?: string
          created_by?: string | null
          direction?: string
          external_account_id?: string | null
          id?: string
          last_sync_at?: string | null
          last_sync_error?: string | null
          last_sync_status?: string | null
          organization_id: string
          portal: string
          portal_credentials_encrypted?: string | null
          settings?: NonNullable<Json>
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activated?: boolean
          authentication_mode?: string
          created_at?: string
          created_by?: string | null
          direction?: string
          external_account_id?: string | null
          id?: string
          last_sync_at?: string | null
          last_sync_error?: string | null
          last_sync_status?: string | null
          organization_id?: string
          portal?: string
          portal_credentials_encrypted?: string | null
          settings?: NonNullable<Json>
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_index_keys: {
        Row: {
          created_at: string
          created_by: string | null
          environment: string
          id: string
          key_hash: string
          key_type: string
          last_used_at: string | null
          last4: string
          portal: string
          prefix: string
          revoked_at: string | null
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          environment?: string
          id?: string
          key_hash: string
          key_type?: string
          last_used_at?: string | null
          last4: string
          portal: string
          prefix: string
          revoked_at?: string | null
          source?: string
          status?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          environment?: string
          id?: string
          key_hash?: string
          key_type?: string
          last_used_at?: string | null
          last4?: string
          portal?: string
          prefix?: string
          revoked_at?: string | null
          source?: string
          status?: string
        }
        Relationships: []
      }
      portal_index_state: {
        Row: {
          active: boolean
          inactive_since: string | null
          last_active_at: string | null
          organization_id: string
          portal: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active: boolean
          inactive_since?: string | null
          last_active_at?: string | null
          organization_id: string
          portal: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          inactive_since?: string | null
          last_active_at?: string | null
          organization_id?: string
          portal?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_index_state_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_integrations: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          created_by: string | null
          credential_hash: string | null
          credential_prefix: string | null
          credential_secret: string | null
          enabled: boolean
          endpoint_url: string | null
          external_agency_id: string | null
          id: string
          last_error: string | null
          last_error_at: string | null
          last_sync_at: string | null
          organization_id: string
          portal_key: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          credential_hash?: string | null
          credential_prefix?: string | null
          credential_secret?: string | null
          enabled?: boolean
          endpoint_url?: string | null
          external_agency_id?: string | null
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_sync_at?: string | null
          organization_id: string
          portal_key: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          credential_hash?: string | null
          credential_prefix?: string | null
          credential_secret?: string | null
          enabled?: boolean
          endpoint_url?: string | null
          external_agency_id?: string | null
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          last_sync_at?: string | null
          organization_id?: string
          portal_key?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_integrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_lead_links: {
        Row: {
          created_at: string
          environment: string
          external_lead_id: string
          id: string
          last_email_notified_at: string | null
          last_message_id: string | null
          lead_id: string | null
          organization_id: string
          portal: string
          status_desired: string | null
          status_remote: string | null
          status_sent: string | null
          status_sync_error: string | null
          status_synced_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          environment?: string
          external_lead_id: string
          id?: string
          last_email_notified_at?: string | null
          last_message_id?: string | null
          lead_id?: string | null
          organization_id: string
          portal: string
          status_desired?: string | null
          status_remote?: string | null
          status_sent?: string | null
          status_sync_error?: string | null
          status_synced_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          environment?: string
          external_lead_id?: string
          id?: string
          last_email_notified_at?: string | null
          last_message_id?: string | null
          lead_id?: string | null
          organization_id?: string
          portal?: string
          status_desired?: string | null
          status_remote?: string | null
          status_sent?: string | null
          status_sync_error?: string | null
          status_synced_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_lead_links_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_lead_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_listing_versions: {
        Row: {
          accepted_version: string | null
          conflict: boolean
          created_at: string
          environment: string
          external_id: string
          id: string
          last_error: string | null
          last_operation: string | null
          last_status: string | null
          organization_id: string
          portal: string
          property_id: string
          source_version: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_version?: string | null
          conflict?: boolean
          created_at?: string
          environment?: string
          external_id: string
          id?: string
          last_error?: string | null
          last_operation?: string | null
          last_status?: string | null
          organization_id: string
          portal: string
          property_id: string
          source_version?: string
          updated_at?: string
        }
        Update: {
          accepted_version?: string | null
          conflict?: boolean
          created_at?: string
          environment?: string
          external_id?: string
          id?: string
          last_error?: string | null
          last_operation?: string | null
          last_status?: string | null
          organization_id?: string
          portal?: string
          property_id?: string
          source_version?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_listing_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_listing_versions_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_listings: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          external_id: string | null
          id: string
          imobiliare_mode: string | null
          last_error: string | null
          last_event_at: string | null
          last_sync_at: string | null
          last_warning: string | null
          organization_id: string
          portal: string
          portal_offers: NonNullable<Json>
          property_id: string
          public_url: string | null
          published_at: string | null
          status: string
          storia_advert_states: NonNullable<Json>
          updated_at: string
          updated_by: string | null
          valid_to: string | null
          withdraw_reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          external_id?: string | null
          id?: string
          imobiliare_mode?: string | null
          last_error?: string | null
          last_event_at?: string | null
          last_sync_at?: string | null
          last_warning?: string | null
          organization_id: string
          portal: string
          portal_offers?: NonNullable<Json>
          property_id: string
          public_url?: string | null
          published_at?: string | null
          status?: string
          storia_advert_states?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          valid_to?: string | null
          withdraw_reason?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          external_id?: string | null
          id?: string
          imobiliare_mode?: string | null
          last_error?: string | null
          last_event_at?: string | null
          last_sync_at?: string | null
          last_warning?: string | null
          organization_id?: string
          portal?: string
          portal_offers?: NonNullable<Json>
          property_id?: string
          public_url?: string | null
          published_at?: string | null
          status?: string
          storia_advert_states?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
          valid_to?: string | null
          withdraw_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_listings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_listings_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_messages: {
        Row: {
          attempts: number
          body: string | null
          conversation_id: string | null
          created_at: string
          delivery_error: string | null
          delivery_status: string | null
          direction: string
          expires_at: string
          external_message_id: string | null
          id: string
          lead_id: string | null
          next_attempt_at: string | null
          organization_id: string
          portal: string
          property_id: string | null
          sender_email: string | null
          sender_name: string | null
          sender_phone: string | null
          sent_at: string
          sent_by: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body?: string | null
          conversation_id?: string | null
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string | null
          direction?: string
          expires_at?: string
          external_message_id?: string | null
          id?: string
          lead_id?: string | null
          next_attempt_at?: string | null
          organization_id: string
          portal: string
          property_id?: string | null
          sender_email?: string | null
          sender_name?: string | null
          sender_phone?: string | null
          sent_at?: string
          sent_by?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          body?: string | null
          conversation_id?: string | null
          created_at?: string
          delivery_error?: string | null
          delivery_status?: string | null
          direction?: string
          expires_at?: string
          external_message_id?: string | null
          id?: string
          lead_id?: string | null
          next_attempt_at?: string | null
          organization_id?: string
          portal?: string
          property_id?: string | null
          sender_email?: string | null
          sender_name?: string | null
          sender_phone?: string | null
          sent_at?: string
          sent_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_messages_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_messages_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_oauth_states: {
        Row: {
          code_verifier_encrypted: string | null
          consumed_at: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          organization_id: string
          portal: string
          state_hash: string
        }
        ComputedFields: never
        Insert: {
          code_verifier_encrypted?: string | null
          consumed_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          organization_id: string
          portal: string
          state_hash: string
        }
        Update: {
          code_verifier_encrypted?: string | null
          consumed_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          organization_id?: string
          portal?: string
          state_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_oauth_states_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_operation_locks: {
        Row: {
          created_at: string
          expires_at: string
          lock_key: string
          organization_id: string
          owner_token: string
          portal: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          lock_key: string
          organization_id: string
          owner_token: string
          portal: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          lock_key?: string
          organization_id?: string
          owner_token?: string
          portal?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_operation_locks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_operation_logs: {
        Row: {
          actor_id: string | null
          created_at: string
          duration_ms: number | null
          environment: string | null
          error_code: string | null
          error_message: string | null
          external_id: string | null
          http_status: number | null
          id: string
          operation: string
          organization_id: string
          portal: string
          portal_response: Json | null
          property_id: string | null
          source_version: string | null
          success: boolean
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          duration_ms?: number | null
          environment?: string | null
          error_code?: string | null
          error_message?: string | null
          external_id?: string | null
          http_status?: number | null
          id?: string
          operation: string
          organization_id: string
          portal: string
          portal_response?: Json | null
          property_id?: string | null
          source_version?: string | null
          success: boolean
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          duration_ms?: number | null
          environment?: string | null
          error_code?: string | null
          error_message?: string | null
          external_id?: string | null
          http_status?: number | null
          id?: string
          operation?: string
          organization_id?: string
          portal?: string
          portal_response?: Json | null
          property_id?: string | null
          source_version?: string | null
          success?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "portal_operation_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_operation_logs_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_publications: {
        Row: {
          alert_error_key: string | null
          alert_last_at: string | null
          alert_message: string | null
          alert_operation: string | null
          alert_since: string | null
          alert_temporary: boolean
          created_at: string
          created_by: string | null
          enabled: boolean
          external_ref: string | null
          id: string
          imobiliare_mode: string | null
          imoradar_opt_out: boolean
          last_error: string | null
          last_synced_at: string | null
          last_warning: string | null
          organization_id: string
          portal_key: string
          promoted: boolean
          property_id: string
          status: string
          updated_at: string
          updated_by: string | null
          withdraw_reason: string | null
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          alert_error_key?: string | null
          alert_last_at?: string | null
          alert_message?: string | null
          alert_operation?: string | null
          alert_since?: string | null
          alert_temporary?: boolean
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          external_ref?: string | null
          id?: string
          imobiliare_mode?: string | null
          imoradar_opt_out?: boolean
          last_error?: string | null
          last_synced_at?: string | null
          last_warning?: string | null
          organization_id: string
          portal_key: string
          promoted?: boolean
          property_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          withdraw_reason?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          alert_error_key?: string | null
          alert_last_at?: string | null
          alert_message?: string | null
          alert_operation?: string | null
          alert_since?: string | null
          alert_temporary?: boolean
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          external_ref?: string | null
          id?: string
          imobiliare_mode?: string | null
          imoradar_opt_out?: boolean
          last_error?: string | null
          last_synced_at?: string | null
          last_warning?: string | null
          organization_id?: string
          portal_key?: string
          promoted?: boolean
          property_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          withdraw_reason?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_publications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_publications_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_publish_fairness: {
        Row: {
          agency_turns: NonNullable<Json>
          last_claimed_at: string
          portal_key: string
        }
        ComputedFields: never
        Insert: {
          agency_turns?: NonNullable<Json>
          last_claimed_at?: string
          portal_key: string
        }
        Update: {
          agency_turns?: NonNullable<Json>
          last_claimed_at?: string
          portal_key?: string
        }
        Relationships: []
      }
      portal_publish_jobs: {
        Row: {
          attempts: number
          cancelled_at: string | null
          claim_token: string | null
          contact_update_requested_by: string | null
          created_at: string
          enabled: boolean
          finished_at: string | null
          followup_at: string | null
          id: string
          imobiliare_mode: string | null
          imobiliare_promotions: Json | null
          lacheie_image_limit_retry_of: string | null
          locked_at: string | null
          mva_sync_id: string | null
          mva_withdraw_idstr: string | null
          mva_withdraw_requested_at: string | null
          next_attempt_at: string
          next_choice_at: string | null
          next_choice_by: string | null
          next_choice_enabled: boolean | null
          next_choice_job: Json | null
          ofera_intent: string | null
          operation: string
          organization_id: string
          portal_key: string
          promoted: boolean | null
          property_id: string
          republish_batch_id: string | null
          requested_by: string
          result_action: string | null
          result_message: string | null
          result_ok: boolean | null
          status: string
          superadmin: boolean
          sync_existing: boolean
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          cancelled_at?: string | null
          claim_token?: string | null
          contact_update_requested_by?: string | null
          created_at?: string
          enabled: boolean
          finished_at?: string | null
          followup_at?: string | null
          id?: string
          imobiliare_mode?: string | null
          imobiliare_promotions?: Json | null
          lacheie_image_limit_retry_of?: string | null
          locked_at?: string | null
          mva_sync_id?: string | null
          mva_withdraw_idstr?: string | null
          mva_withdraw_requested_at?: string | null
          next_attempt_at?: string
          next_choice_at?: string | null
          next_choice_by?: string | null
          next_choice_enabled?: boolean | null
          next_choice_job?: Json | null
          ofera_intent?: string | null
          operation?: string
          organization_id: string
          portal_key: string
          promoted?: boolean | null
          property_id: string
          republish_batch_id?: string | null
          requested_by: string
          result_action?: string | null
          result_message?: string | null
          result_ok?: boolean | null
          status?: string
          superadmin?: boolean
          sync_existing?: boolean
        }
        Update: {
          attempts?: number
          cancelled_at?: string | null
          claim_token?: string | null
          contact_update_requested_by?: string | null
          created_at?: string
          enabled?: boolean
          finished_at?: string | null
          followup_at?: string | null
          id?: string
          imobiliare_mode?: string | null
          imobiliare_promotions?: Json | null
          lacheie_image_limit_retry_of?: string | null
          locked_at?: string | null
          mva_sync_id?: string | null
          mva_withdraw_idstr?: string | null
          mva_withdraw_requested_at?: string | null
          next_attempt_at?: string
          next_choice_at?: string | null
          next_choice_by?: string | null
          next_choice_enabled?: boolean | null
          next_choice_job?: Json | null
          ofera_intent?: string | null
          operation?: string
          organization_id?: string
          portal_key?: string
          promoted?: boolean | null
          property_id?: string
          republish_batch_id?: string | null
          requested_by?: string
          result_action?: string | null
          result_message?: string | null
          result_ok?: boolean | null
          status?: string
          superadmin?: boolean
          sync_existing?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "portal_publish_jobs_mva_sync_id_fkey"
            columns: ["mva_sync_id"]
            isOneToOne: false
            referencedRelation: "mva_initial_syncs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_publish_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_publish_jobs_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_publish_jobs_republish_batch_id_fkey"
            columns: ["republish_batch_id"]
            isOneToOne: false
            referencedRelation: "portal_republish_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_publish_schedules: {
        Row: {
          created_at: string
          finished_at: string | null
          finished_by: string | null
          id: string
          locked_at: string | null
          organization_id: string
          portal_key: string
          promoted: boolean | null
          property_id: string
          reason: string | null
          requested_by: string
          scheduled_at: string
          status: string
          superadmin: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finished_at?: string | null
          finished_by?: string | null
          id?: string
          locked_at?: string | null
          organization_id: string
          portal_key: string
          promoted?: boolean | null
          property_id: string
          reason?: string | null
          requested_by: string
          scheduled_at: string
          status?: string
          superadmin?: boolean
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          finished_by?: string | null
          id?: string
          locked_at?: string | null
          organization_id?: string
          portal_key?: string
          promoted?: boolean | null
          property_id?: string
          reason?: string | null
          requested_by?: string
          scheduled_at?: string
          status?: string
          superadmin?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "portal_publish_schedules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_publish_schedules_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_relay_health: {
        Row: {
          consecutive_failures: number
          first_failure_at: string | null
          id: boolean
          last_checked_at: string | null
          paused_until: string | null
          probe_locked_until: string | null
          responding: boolean | null
        }
        ComputedFields: never
        Insert: {
          consecutive_failures?: number
          first_failure_at?: string | null
          id?: boolean
          last_checked_at?: string | null
          paused_until?: string | null
          probe_locked_until?: string | null
          responding?: boolean | null
        }
        Update: {
          consecutive_failures?: number
          first_failure_at?: string | null
          id?: boolean
          last_checked_at?: string | null
          paused_until?: string | null
          probe_locked_until?: string | null
          responding?: boolean | null
        }
        Relationships: []
      }
      portal_republish_batches: {
        Row: {
          created_at: string
          developments_total: number
          failed: number
          finished_at: string | null
          id: string
          kind: string
          organization_id: string
          portal_keys: string[]
          requested_by: string
          scope: string
          skipped: number
          skipped_items: NonNullable<Json>
          status: string
          succeeded: number
          total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          developments_total?: number
          failed?: number
          finished_at?: string | null
          id?: string
          kind?: string
          organization_id: string
          portal_keys?: string[]
          requested_by: string
          scope?: string
          skipped?: number
          skipped_items?: NonNullable<Json>
          status?: string
          succeeded?: number
          total?: number
        }
        Update: {
          created_at?: string
          developments_total?: number
          failed?: number
          finished_at?: string | null
          id?: string
          kind?: string
          organization_id?: string
          portal_keys?: string[]
          requested_by?: string
          scope?: string
          skipped?: number
          skipped_items?: NonNullable<Json>
          status?: string
          succeeded?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "portal_republish_batches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_slot_allocations: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          portal_key: string
          slots: number | null
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          portal_key: string
          slots?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          portal_key?: string
          slots?: number | null
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_slot_allocations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_slot_limits: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          portal_key: string
          total_slots: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          portal_key: string
          total_slots?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          portal_key?: string
          total_slots?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_slot_limits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_slot_withdraw_items: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          id: string
          job_id: string
          organization_id: string
          portal_key: string
          position: number
          processed_at: string | null
          property_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          job_id: string
          organization_id: string
          portal_key: string
          position?: number
          processed_at?: string | null
          property_id: string
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string
          organization_id?: string
          portal_key?: string
          position?: number
          processed_at?: string | null
          property_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_slot_withdraw_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "portal_slot_withdraw_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_slot_withdraw_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_slot_withdraw_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_slot_withdraw_jobs: {
        Row: {
          cancel_requested: boolean
          created_at: string
          done: number
          failed: number
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string | null
          organization_id: string
          portal_key: string
          reason: string
          started_at: string | null
          started_by: string | null
          status: string
          total: number
        }
        ComputedFields: never
        Insert: {
          cancel_requested?: boolean
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string | null
          organization_id: string
          portal_key: string
          reason?: string
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
        }
        Update: {
          cancel_requested?: boolean
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string | null
          organization_id?: string
          portal_key?: string
          reason?: string
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "portal_slot_withdraw_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_status_withdraw_items: {
        Row: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          max_attempts: number
          message: string | null
          next_attempt_at: string | null
          organization_id: string
          portal_key: string
          property_id: string
          reason: string
          requested_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          max_attempts?: number
          message?: string | null
          next_attempt_at?: string | null
          organization_id: string
          portal_key: string
          property_id: string
          reason: string
          requested_by?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          max_attempts?: number
          message?: string | null
          next_attempt_at?: string | null
          organization_id?: string
          portal_key?: string
          property_id?: string
          reason?: string
          requested_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_status_withdraw_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_status_withdraw_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_taxonomy_cache: {
        Row: {
          categories: NonNullable<Json>
          created_at: string
          discrepancies: NonNullable<Json>
          fetched_at: string
          fetched_by: string | null
          id: string
          organization_id: string | null
          portal: string
          site_urn: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          categories?: NonNullable<Json>
          created_at?: string
          discrepancies?: NonNullable<Json>
          fetched_at?: string
          fetched_by?: string | null
          id?: string
          organization_id?: string | null
          portal: string
          site_urn: string
          updated_at?: string
        }
        Update: {
          categories?: NonNullable<Json>
          created_at?: string
          discrepancies?: NonNullable<Json>
          fetched_at?: string
          fetched_by?: string | null
          id?: string
          organization_id?: string | null
          portal?: string
          site_urn?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "portal_taxonomy_cache_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_unmatched_messages: {
        Row: {
          ad_ref: string | null
          assigned_at: string | null
          assigned_by: string | null
          assigned_lead_id: string | null
          assigned_organization_id: string | null
          assigned_property_id: string | null
          body: string | null
          conversation_id: string | null
          created_at: string
          expires_at: string
          external_message_id: string | null
          id: string
          portal: string
          sender_email: string | null
          sender_name: string | null
          sender_phone: string | null
          sent_at: string
          status: string
          webhook_event_id: string | null
        }
        ComputedFields: never
        Insert: {
          ad_ref?: string | null
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_lead_id?: string | null
          assigned_organization_id?: string | null
          assigned_property_id?: string | null
          body?: string | null
          conversation_id?: string | null
          created_at?: string
          expires_at?: string
          external_message_id?: string | null
          id?: string
          portal: string
          sender_email?: string | null
          sender_name?: string | null
          sender_phone?: string | null
          sent_at?: string
          status?: string
          webhook_event_id?: string | null
        }
        Update: {
          ad_ref?: string | null
          assigned_at?: string | null
          assigned_by?: string | null
          assigned_lead_id?: string | null
          assigned_organization_id?: string | null
          assigned_property_id?: string | null
          body?: string | null
          conversation_id?: string | null
          created_at?: string
          expires_at?: string
          external_message_id?: string | null
          id?: string
          portal?: string
          sender_email?: string | null
          sender_name?: string | null
          sender_phone?: string | null
          sent_at?: string
          status?: string
          webhook_event_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_unmatched_messages_assigned_organization_id_fkey"
            columns: ["assigned_organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "portal_unmatched_messages_assigned_property_id_fkey"
            columns: ["assigned_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      portal_webhook_events: {
        Row: {
          attempts: number
          external_event_id: string | null
          headers: NonNullable<Json>
          http_method: string
          id: string
          last_attempt_at: string | null
          next_attempt_at: string | null
          organization_id: string | null
          parsed_payload: Json | null
          portal: string
          process_note: string | null
          processed: boolean
          raw_payload: string | null
          received_at: string
          signature_note: string | null
          signature_present: boolean
          signature_valid: boolean | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          external_event_id?: string | null
          headers?: NonNullable<Json>
          http_method: string
          id?: string
          last_attempt_at?: string | null
          next_attempt_at?: string | null
          organization_id?: string | null
          parsed_payload?: Json | null
          portal: string
          process_note?: string | null
          processed?: boolean
          raw_payload?: string | null
          received_at?: string
          signature_note?: string | null
          signature_present?: boolean
          signature_valid?: boolean | null
        }
        Update: {
          attempts?: number
          external_event_id?: string | null
          headers?: NonNullable<Json>
          http_method?: string
          id?: string
          last_attempt_at?: string | null
          next_attempt_at?: string | null
          organization_id?: string | null
          parsed_payload?: Json | null
          portal?: string
          process_note?: string | null
          processed?: boolean
          raw_payload?: string | null
          received_at?: string
          signature_note?: string | null
          signature_present?: boolean
          signature_valid?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "portal_webhook_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      postal_code_resolution_attempts: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          organization_id: string
          outcome: string
          postal_code: string | null
          property_id: string | null
          source: string | null
          used_provider: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          organization_id: string
          outcome: string
          postal_code?: string | null
          property_id?: string | null
          source?: string | null
          used_provider?: boolean
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          organization_id?: string
          outcome?: string
          postal_code?: string | null
          property_id?: string | null
          source?: string | null
          used_provider?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "postal_code_resolution_attempts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "postal_code_resolution_attempts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      private_listing_imports: {
        Row: {
          consent_at: string
          external_id: string
          imported_by: string
          listing_id: string | null
          organization_id: string
          property_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          consent_at?: string
          external_id: string
          imported_by: string
          listing_id?: string | null
          organization_id: string
          property_id: string
          source: string
        }
        Update: {
          consent_at?: string
          external_id?: string
          imported_by?: string
          listing_id?: string | null
          organization_id?: string
          property_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "private_listing_imports_listing_id_fkey"
            columns: ["listing_id"]
            isOneToOne: false
            referencedRelation: "listings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "private_listing_imports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "private_listing_imports_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          is_active: boolean
          job_title: string | null
          listing_phone: string | null
          onboarding_tour_seen_at: string | null
          organization_id: string | null
          phone: string | null
          public_bio: string | null
          public_profile_enabled: boolean
          public_profile_hidden: boolean
          public_show_phone: boolean
          public_slug: string | null
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id: string
          is_active?: boolean
          job_title?: string | null
          listing_phone?: string | null
          onboarding_tour_seen_at?: string | null
          organization_id?: string | null
          phone?: string | null
          public_bio?: string | null
          public_profile_enabled?: boolean
          public_profile_hidden?: boolean
          public_show_phone?: boolean
          public_slug?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          is_active?: boolean
          job_title?: string | null
          listing_phone?: string | null
          onboarding_tour_seen_at?: string | null
          organization_id?: string | null
          phone?: string | null
          public_bio?: string | null
          public_profile_enabled?: boolean
          public_profile_hidden?: boolean
          public_show_phone?: boolean
          public_slug?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      promotion_allocations: {
        Row: {
          amount: number | null
          created_at: string
          id: string
          organization_id: string
          portal_key: string
          service_key: string
          updated_at: string
          updated_by: string | null
          used: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          created_at?: string
          id?: string
          organization_id: string
          portal_key: string
          service_key: string
          updated_at?: string
          updated_by?: string | null
          used?: number
          user_id: string
        }
        Update: {
          amount?: number | null
          created_at?: string
          id?: string
          organization_id?: string
          portal_key?: string
          service_key?: string
          updated_at?: string
          updated_by?: string | null
          used?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promotion_allocations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      promotion_service_settings: {
        Row: {
          agency_cap: number | null
          created_at: string
          enabled: boolean
          id: string
          organization_id: string
          portal_key: string
          service_key: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          agency_cap?: number | null
          created_at?: string
          enabled?: boolean
          id?: string
          organization_id: string
          portal_key: string
          service_key: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          agency_cap?: number | null
          created_at?: string
          enabled?: boolean
          id?: string
          organization_id?: string
          portal_key?: string
          service_key?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "promotion_service_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      promotion_withdraw_items: {
        Row: {
          attempts: number
          created_at: string
          error: string | null
          id: string
          job_id: string
          organization_id: string
          portal_key: string
          position: number
          processed_at: string | null
          property_id: string
          service_key: string
          status: string
          target_amount: number | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          job_id: string
          organization_id: string
          portal_key: string
          position?: number
          processed_at?: string | null
          property_id: string
          service_key: string
          status?: string
          target_amount?: number | null
        }
        Update: {
          attempts?: number
          created_at?: string
          error?: string | null
          id?: string
          job_id?: string
          organization_id?: string
          portal_key?: string
          position?: number
          processed_at?: string | null
          property_id?: string
          service_key?: string
          status?: string
          target_amount?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "promotion_withdraw_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "promotion_withdraw_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_withdraw_items_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promotion_withdraw_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      promotion_withdraw_jobs: {
        Row: {
          cancel_requested: boolean
          created_at: string
          done: number
          failed: number
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string | null
          organization_id: string
          portal_key: string
          reason: string
          started_at: string | null
          started_by: string | null
          status: string
          total: number
        }
        ComputedFields: never
        Insert: {
          cancel_requested?: boolean
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string | null
          organization_id: string
          portal_key: string
          reason?: string
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
        }
        Update: {
          cancel_requested?: boolean
          created_at?: string
          done?: number
          failed?: number
          finished_at?: string | null
          id?: string
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string | null
          organization_id?: string
          portal_key?: string
          reason?: string
          started_at?: string | null
          started_by?: string | null
          status?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "promotion_withdraw_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      properstar_index_state: {
        Row: {
          active: boolean
          inactive_since: string | null
          last_active_at: string | null
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active: boolean
          inactive_since?: string | null
          last_active_at?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          inactive_since?: string | null
          last_active_at?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "properstar_index_state_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      properties: {
        Row: {
          additional_spaces: string[]
          address: string | null
          address_apartment: string | null
          address_building: string | null
          address_staircase: string | null
          appliances: string[]
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          balconies: number | null
          balcony: boolean
          balcony_surface: number | null
          bathroom_window: boolean
          bathrooms: number | null
          bedrooms: number | null
          blinds: string[]
          build_year: number | null
          building_amenities: string[]
          building_floors: number | null
          building_structure: string | null
          building_type: string | null
          built_surface: number | null
          category: string | null
          city: string | null
          cloned_from_property_id: string | null
          collab_commission_percent: number | null
          collab_terms: string | null
          collaboration: boolean
          collaboration_imported: boolean
          collaboration_opted_out: boolean
          comfort: string | null
          commercial_location: string | null
          commission: string | null
          construction_stage: string | null
          cooling_systems: string[]
          county: string | null
          county_siruta_code: number | null
          created_at: string
          created_by: string | null
          currency: string
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          destination: string | null
          development_id: string | null
          development_withdrawn_at: string | null
          district: string | null
          energy_class: string | null
          entry_door: string[]
          external_id: string | null
          external_reference: string | null
          features: string[]
          finish_state: string | null
          flood_risk: boolean | null
          floor: number | null
          floor_finishes: string[]
          floor_label: string | null
          for_rent: boolean
          for_sale: boolean
          furnishing: string | null
          garages: number | null
          garden_surface: number | null
          has_attic: boolean
          has_basement: boolean
          has_ground_floor: boolean
          has_loft: boolean
          has_semi_basement: boolean
          heating: string | null
          heating_systems: string[]
          id: string
          insulation: string[]
          interior_doors: string[]
          internal_notes: string | null
          is_exclusive: boolean | null
          key_in_agency: boolean
          kitchen_features: string[]
          kitchens: number | null
          land_classification: string | null
          land_surface: number | null
          last_activity_at: string | null
          lat: number | null
          layout: string | null
          lng: number | null
          locality_siruta_code: number | null
          location_precise: boolean
          market: string | null
          metering: string[]
          misc_features: string[]
          negotiable: boolean
          open_kitchen: boolean
          organization_id: string
          orientation: string | null
          owner_contact_id: string | null
          parking: string | null
          parking_spaces: number | null
          pet_friendly: boolean
          postal_code: string | null
          postal_code_resolved_at: string | null
          postal_code_resolved_from: string | null
          postal_code_source: string | null
          pre_archive_status:
            | Database["public"]["Enums"]["property_status"]
            | null
          pre_delete_status:
            | Database["public"]["Enums"]["property_status"]
            | null
          price: number | null
          price_plus_vat: boolean
          property_type: string
          public_slug: string | null
          publish_status: string
          published_at: string | null
          recessed_floors: number | null
          reference: string | null
          renovation_year: number | null
          rent_currency: string | null
          rent_price: number | null
          rooms: number | null
          sale_currency: string | null
          sale_price: number | null
          seismic_risk: string | null
          shutters: string[]
          source: string | null
          status: Database["public"]["Enums"]["property_status"]
          storia_auto_renew: boolean | null
          street: string | null
          street_arrangement: string[]
          street_frontage: number | null
          street_number: string | null
          surface: number | null
          tags: string[]
          terrace_surface: number | null
          terraces: number | null
          title: string
          total_usable_surface: number | null
          transaction_kind: Database["public"]["Enums"]["transaction_kind"]
          uat_siruta_code: number | null
          updated_at: string
          updated_by: string | null
          usable_surface: number | null
          utilities: string[]
          vat_included: boolean
          video_url: string | null
          views: string[]
          virtual_tour_url: string | null
          wall_finishes: string[]
          windows: string[]
          collaboration_offer_key: Record<string, unknown> | null
          collaboration_visible: boolean | null
        }
        ComputedFields: "collaboration_offer_key" | "collaboration_visible"
        Insert: {
          additional_spaces?: string[]
          address?: string | null
          address_apartment?: string | null
          address_building?: string | null
          address_staircase?: string | null
          appliances?: string[]
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          balconies?: number | null
          balcony?: boolean
          balcony_surface?: number | null
          bathroom_window?: boolean
          bathrooms?: number | null
          bedrooms?: number | null
          blinds?: string[]
          build_year?: number | null
          building_amenities?: string[]
          building_floors?: number | null
          building_structure?: string | null
          building_type?: string | null
          built_surface?: number | null
          category?: string | null
          city?: string | null
          cloned_from_property_id?: string | null
          collab_commission_percent?: number | null
          collab_terms?: string | null
          collaboration?: boolean
          collaboration_imported?: boolean
          collaboration_opted_out?: boolean
          comfort?: string | null
          commercial_location?: string | null
          commission?: string | null
          construction_stage?: string | null
          cooling_systems?: string[]
          county?: string | null
          county_siruta_code?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          destination?: string | null
          development_id?: string | null
          development_withdrawn_at?: string | null
          district?: string | null
          energy_class?: string | null
          entry_door?: string[]
          external_id?: string | null
          external_reference?: string | null
          features?: string[]
          finish_state?: string | null
          flood_risk?: boolean | null
          floor?: number | null
          floor_finishes?: string[]
          floor_label?: string | null
          for_rent?: boolean
          for_sale?: boolean
          furnishing?: string | null
          garages?: number | null
          garden_surface?: number | null
          has_attic?: boolean
          has_basement?: boolean
          has_ground_floor?: boolean
          has_loft?: boolean
          has_semi_basement?: boolean
          heating?: string | null
          heating_systems?: string[]
          id?: string
          insulation?: string[]
          interior_doors?: string[]
          internal_notes?: string | null
          is_exclusive?: boolean | null
          key_in_agency?: boolean
          kitchen_features?: string[]
          kitchens?: number | null
          land_classification?: string | null
          land_surface?: number | null
          last_activity_at?: string | null
          lat?: number | null
          layout?: string | null
          lng?: number | null
          locality_siruta_code?: number | null
          location_precise?: boolean
          market?: string | null
          metering?: string[]
          misc_features?: string[]
          negotiable?: boolean
          open_kitchen?: boolean
          organization_id: string
          orientation?: string | null
          owner_contact_id?: string | null
          parking?: string | null
          parking_spaces?: number | null
          pet_friendly?: boolean
          postal_code?: string | null
          postal_code_resolved_at?: string | null
          postal_code_resolved_from?: string | null
          postal_code_source?: string | null
          pre_archive_status?:
            | Database["public"]["Enums"]["property_status"]
            | null
          pre_delete_status?:
            | Database["public"]["Enums"]["property_status"]
            | null
          price?: number | null
          price_plus_vat?: boolean
          property_type?: string
          public_slug?: string | null
          publish_status?: string
          published_at?: string | null
          recessed_floors?: number | null
          reference?: string | null
          renovation_year?: number | null
          rent_currency?: string | null
          rent_price?: number | null
          rooms?: number | null
          sale_currency?: string | null
          sale_price?: number | null
          seismic_risk?: string | null
          shutters?: string[]
          source?: string | null
          status?: Database["public"]["Enums"]["property_status"]
          storia_auto_renew?: boolean | null
          street?: string | null
          street_arrangement?: string[]
          street_frontage?: number | null
          street_number?: string | null
          surface?: number | null
          tags?: string[]
          terrace_surface?: number | null
          terraces?: number | null
          title: string
          total_usable_surface?: number | null
          transaction_kind?: Database["public"]["Enums"]["transaction_kind"]
          uat_siruta_code?: number | null
          updated_at?: string
          updated_by?: string | null
          usable_surface?: number | null
          utilities?: string[]
          vat_included?: boolean
          video_url?: string | null
          views?: string[]
          virtual_tour_url?: string | null
          wall_finishes?: string[]
          windows?: string[]
        }
        Update: {
          additional_spaces?: string[]
          address?: string | null
          address_apartment?: string | null
          address_building?: string | null
          address_staircase?: string | null
          appliances?: string[]
          archived_at?: string | null
          archived_by?: string | null
          assigned_to?: string | null
          balconies?: number | null
          balcony?: boolean
          balcony_surface?: number | null
          bathroom_window?: boolean
          bathrooms?: number | null
          bedrooms?: number | null
          blinds?: string[]
          build_year?: number | null
          building_amenities?: string[]
          building_floors?: number | null
          building_structure?: string | null
          building_type?: string | null
          built_surface?: number | null
          category?: string | null
          city?: string | null
          cloned_from_property_id?: string | null
          collab_commission_percent?: number | null
          collab_terms?: string | null
          collaboration?: boolean
          collaboration_imported?: boolean
          collaboration_opted_out?: boolean
          comfort?: string | null
          commercial_location?: string | null
          commission?: string | null
          construction_stage?: string | null
          cooling_systems?: string[]
          county?: string | null
          county_siruta_code?: number | null
          created_at?: string
          created_by?: string | null
          currency?: string
          deleted_at?: string | null
          deleted_by?: string | null
          description?: string | null
          destination?: string | null
          development_id?: string | null
          development_withdrawn_at?: string | null
          district?: string | null
          energy_class?: string | null
          entry_door?: string[]
          external_id?: string | null
          external_reference?: string | null
          features?: string[]
          finish_state?: string | null
          flood_risk?: boolean | null
          floor?: number | null
          floor_finishes?: string[]
          floor_label?: string | null
          for_rent?: boolean
          for_sale?: boolean
          furnishing?: string | null
          garages?: number | null
          garden_surface?: number | null
          has_attic?: boolean
          has_basement?: boolean
          has_ground_floor?: boolean
          has_loft?: boolean
          has_semi_basement?: boolean
          heating?: string | null
          heating_systems?: string[]
          id?: string
          insulation?: string[]
          interior_doors?: string[]
          internal_notes?: string | null
          is_exclusive?: boolean | null
          key_in_agency?: boolean
          kitchen_features?: string[]
          kitchens?: number | null
          land_classification?: string | null
          land_surface?: number | null
          last_activity_at?: string | null
          lat?: number | null
          layout?: string | null
          lng?: number | null
          locality_siruta_code?: number | null
          location_precise?: boolean
          market?: string | null
          metering?: string[]
          misc_features?: string[]
          negotiable?: boolean
          open_kitchen?: boolean
          organization_id?: string
          orientation?: string | null
          owner_contact_id?: string | null
          parking?: string | null
          parking_spaces?: number | null
          pet_friendly?: boolean
          postal_code?: string | null
          postal_code_resolved_at?: string | null
          postal_code_resolved_from?: string | null
          postal_code_source?: string | null
          pre_archive_status?:
            | Database["public"]["Enums"]["property_status"]
            | null
          pre_delete_status?:
            | Database["public"]["Enums"]["property_status"]
            | null
          price?: number | null
          price_plus_vat?: boolean
          property_type?: string
          public_slug?: string | null
          publish_status?: string
          published_at?: string | null
          recessed_floors?: number | null
          reference?: string | null
          renovation_year?: number | null
          rent_currency?: string | null
          rent_price?: number | null
          rooms?: number | null
          sale_currency?: string | null
          sale_price?: number | null
          seismic_risk?: string | null
          shutters?: string[]
          source?: string | null
          status?: Database["public"]["Enums"]["property_status"]
          storia_auto_renew?: boolean | null
          street?: string | null
          street_arrangement?: string[]
          street_frontage?: number | null
          street_number?: string | null
          surface?: number | null
          tags?: string[]
          terrace_surface?: number | null
          terraces?: number | null
          title?: string
          total_usable_surface?: number | null
          transaction_kind?: Database["public"]["Enums"]["transaction_kind"]
          uat_siruta_code?: number | null
          updated_at?: string
          updated_by?: string | null
          usable_surface?: number | null
          utilities?: string[]
          vat_included?: boolean
          video_url?: string | null
          views?: string[]
          virtual_tour_url?: string | null
          wall_finishes?: string[]
          windows?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "properties_cloned_from_property_id_fkey"
            columns: ["cloned_from_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_county_siruta_code_fkey"
            columns: ["county_siruta_code"]
            isOneToOne: false
            referencedRelation: "ro_counties"
            referencedColumns: ["siruta_code"]
          },
          {
            foreignKeyName: "properties_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_locality_siruta_code_fkey"
            columns: ["locality_siruta_code"]
            isOneToOne: false
            referencedRelation: "ro_localities"
            referencedColumns: ["siruta_code"]
          },
          {
            foreignKeyName: "properties_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_owner_contact_id_fkey"
            columns: ["owner_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_uat_siruta_code_fkey"
            columns: ["uat_siruta_code"]
            isOneToOne: false
            referencedRelation: "ro_uats"
            referencedColumns: ["siruta_code"]
          },
        ]
      }
      property_capture_sources: {
        Row: {
          captured_at: string | null
          created_at: string
          created_by: string | null
          normalized_url: string
          organization_id: string
          property_id: string
          site: string
          source_url: string
        }
        ComputedFields: never
        Insert: {
          captured_at?: string | null
          created_at?: string
          created_by?: string | null
          normalized_url: string
          organization_id: string
          property_id: string
          site: string
          source_url: string
        }
        Update: {
          captured_at?: string | null
          created_at?: string
          created_by?: string | null
          normalized_url?: string
          organization_id?: string
          property_id?: string
          site?: string
          source_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_capture_sources_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_copy_image_removals: {
        Row: {
          attempts: number
          copy_id: string | null
          created_at: string
          next_attempt_at: string
          organization_id: string | null
          path: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          copy_id?: string | null
          created_at?: string
          next_attempt_at?: string
          organization_id?: string | null
          path: string
        }
        Update: {
          attempts?: number
          copy_id?: string | null
          created_at?: string
          next_attempt_at?: string
          organization_id?: string | null
          path?: string
        }
        Relationships: []
      }
      property_copy_image_sync_queue: {
        Row: {
          attempts: number
          copy_id: string
          last_attempt_at: string | null
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          organization_id: string | null
          original_id: string
          requested_at: string
          requested_by: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          copy_id: string
          last_attempt_at?: string | null
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          organization_id?: string | null
          original_id: string
          requested_at?: string
          requested_by?: string | null
          version?: number
        }
        Update: {
          attempts?: number
          copy_id?: string
          last_attempt_at?: string | null
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          organization_id?: string | null
          original_id?: string
          requested_at?: string
          requested_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "property_copy_image_sync_queue_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_copy_sync_deletions: {
        Row: {
          copy_id: string
          created_at: string
          deleted_at: string
          original_id: string
        }
        ComputedFields: never
        Insert: {
          copy_id: string
          created_at?: string
          deleted_at: string
          original_id: string
        }
        Update: {
          copy_id?: string
          created_at?: string
          deleted_at?: string
          original_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_copy_sync_deletions_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_copy_sync_queue: {
        Row: {
          attempts: number
          copy_id: string
          fields: string[]
          full_sync: boolean
          kind: string
          last_attempt_at: string | null
          last_error: string | null
          next_attempt_at: string
          organization_id: string | null
          original_id: string
          requested_at: string
          requested_by: string | null
          state: Json | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          copy_id: string
          fields?: string[]
          full_sync?: boolean
          kind?: string
          last_attempt_at?: string | null
          last_error?: string | null
          next_attempt_at?: string
          organization_id?: string | null
          original_id: string
          requested_at?: string
          requested_by?: string | null
          state?: Json | null
        }
        Update: {
          attempts?: number
          copy_id?: string
          fields?: string[]
          full_sync?: boolean
          kind?: string
          last_attempt_at?: string | null
          last_error?: string | null
          next_attempt_at?: string
          organization_id?: string | null
          original_id?: string
          requested_at?: string
          requested_by?: string | null
          state?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "property_copy_sync_queue_copy_id_fkey"
            columns: ["copy_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_export_jobs: {
        Row: {
          created_at: string
          file_path: string | null
          filename: string
          finished_at: string | null
          id: string
          last_error: string | null
          organization_id: string
          property_ids: string[]
          requested_by: string
          started_at: string | null
          status: string
          total: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_path?: string | null
          filename: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          organization_id: string
          property_ids: string[]
          requested_by: string
          started_at?: string | null
          status?: string
          total?: number
        }
        Update: {
          created_at?: string
          file_path?: string | null
          filename?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          organization_id?: string
          property_ids?: string[]
          requested_by?: string
          started_at?: string | null
          status?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "property_export_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      property_favorites: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          property_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          property_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          property_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_favorites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_favorites_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_images: {
        Row: {
          alt: string | null
          created_at: string
          created_by: string | null
          height: number | null
          id: string
          include_in_publish: boolean
          is_confidential: boolean
          is_floor_plan: boolean
          is_primary: boolean
          organization_id: string
          position: number
          property_id: string
          source_url: string | null
          storage_path: string | null
          updated_at: string
          updated_by: string | null
          url: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt?: string | null
          created_at?: string
          created_by?: string | null
          height?: number | null
          id?: string
          include_in_publish?: boolean
          is_confidential?: boolean
          is_floor_plan?: boolean
          is_primary?: boolean
          organization_id: string
          position?: number
          property_id: string
          source_url?: string | null
          storage_path?: string | null
          updated_at?: string
          updated_by?: string | null
          url: string
          width?: number | null
        }
        Update: {
          alt?: string | null
          created_at?: string
          created_by?: string | null
          height?: number | null
          id?: string
          include_in_publish?: boolean
          is_confidential?: boolean
          is_floor_plan?: boolean
          is_primary?: boolean
          organization_id?: string
          position?: number
          property_id?: string
          source_url?: string | null
          storage_path?: string | null
          updated_at?: string
          updated_by?: string | null
          url?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "property_images_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_images_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_import_images: {
        Row: {
          attempts: number
          created_at: string
          id: string
          job_id: string
          last_error: string | null
          locked_until: string | null
          ordering: number
          property_id: string
          source_url: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          job_id: string
          last_error?: string | null
          locked_until?: string | null
          ordering?: number
          property_id: string
          source_url: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          job_id?: string
          last_error?: string | null
          locked_until?: string | null
          ordering?: number
          property_id?: string
          source_url?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_import_images_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "property_import_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_import_images_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_import_jobs: {
        Row: {
          created_at: string
          created_by: string | null
          created_count: number
          file_name: string | null
          finished_at: string | null
          id: string
          images_done: number
          images_failed: number
          images_total: number
          organization_id: string
          report: NonNullable<Json>
          skipped_count: number
          source: string
          status: string
          updated_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          created_count?: number
          file_name?: string | null
          finished_at?: string | null
          id?: string
          images_done?: number
          images_failed?: number
          images_total?: number
          organization_id: string
          report?: NonNullable<Json>
          skipped_count?: number
          source: string
          status?: string
          updated_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          created_count?: number
          file_name?: string | null
          finished_at?: string | null
          id?: string
          images_done?: number
          images_failed?: number
          images_total?: number
          organization_id?: string
          report?: NonNullable<Json>
          skipped_count?: number
          source?: string
          status?: string
          updated_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "property_import_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      property_portal_texts: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          enabled: boolean
          id: string
          organization_id: string
          portal_key: string
          property_id: string
          title: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          organization_id: string
          portal_key: string
          property_id: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          organization_id?: string
          portal_key?: string
          property_id?: string
          title?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "property_portal_texts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_portal_texts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      prospect_reviews: {
        Row: {
          created_at: string
          decision: string
          id: string
          notes: string | null
          organization_id: string
          prospect_id: string
          reviewer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decision: string
          id?: string
          notes?: string | null
          organization_id: string
          prospect_id: string
          reviewer_id: string
        }
        Update: {
          created_at?: string
          decision?: string
          id?: string
          notes?: string | null
          organization_id?: string
          prospect_id?: string
          reviewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospect_reviews_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospect_reviews_prospect_id_fkey"
            columns: ["prospect_id"]
            isOneToOne: false
            referencedRelation: "prospects"
            referencedColumns: ["id"]
          },
        ]
      }
      prospecting_runs: {
        Row: {
          candidates_found: number
          completed_at: string | null
          created_at: string
          duplicates_found: number
          error_summary: string | null
          errors_count: number
          id: string
          items_found: number
          items_normalized: number
          organization_id: string
          search_id: string
          started_at: string
          status: string
          workflow_run_id: string | null
        }
        ComputedFields: never
        Insert: {
          candidates_found?: number
          completed_at?: string | null
          created_at?: string
          duplicates_found?: number
          error_summary?: string | null
          errors_count?: number
          id?: string
          items_found?: number
          items_normalized?: number
          organization_id: string
          search_id: string
          started_at?: string
          status?: string
          workflow_run_id?: string | null
        }
        Update: {
          candidates_found?: number
          completed_at?: string | null
          created_at?: string
          duplicates_found?: number
          error_summary?: string | null
          errors_count?: number
          id?: string
          items_found?: number
          items_normalized?: number
          organization_id?: string
          search_id?: string
          started_at?: string
          status?: string
          workflow_run_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospecting_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospecting_runs_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "prospecting_searches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospecting_runs_workflow_run_id_fkey"
            columns: ["workflow_run_id"]
            isOneToOne: false
            referencedRelation: "ai_workflow_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      prospecting_searches: {
        Row: {
          city: string | null
          county: string | null
          created_at: string
          created_by: string
          id: string
          keywords: string[]
          name: string
          organization_id: string
          price_max: number | null
          price_min: number | null
          property_type: string | null
          rooms_max: number | null
          rooms_min: number | null
          source_ids: string[]
          status: string
          surface_max: number | null
          surface_min: number | null
          transaction_type: string | null
          updated_at: string
          workflow_run_id: string | null
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          county?: string | null
          created_at?: string
          created_by: string
          id?: string
          keywords?: string[]
          name: string
          organization_id: string
          price_max?: number | null
          price_min?: number | null
          property_type?: string | null
          rooms_max?: number | null
          rooms_min?: number | null
          source_ids?: string[]
          status?: string
          surface_max?: number | null
          surface_min?: number | null
          transaction_type?: string | null
          updated_at?: string
          workflow_run_id?: string | null
          zone?: string | null
        }
        Update: {
          city?: string | null
          county?: string | null
          created_at?: string
          created_by?: string
          id?: string
          keywords?: string[]
          name?: string
          organization_id?: string
          price_max?: number | null
          price_min?: number | null
          property_type?: string | null
          rooms_max?: number | null
          rooms_min?: number | null
          source_ids?: string[]
          status?: string
          surface_max?: number | null
          surface_min?: number | null
          transaction_type?: string | null
          updated_at?: string
          workflow_run_id?: string | null
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospecting_searches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospecting_searches_workflow_run_id_fkey"
            columns: ["workflow_run_id"]
            isOneToOne: false
            referencedRelation: "ai_workflow_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      prospecting_sources: {
        Row: {
          base_url: string | null
          configuration: NonNullable<Json>
          created_at: string
          enabled: boolean
          id: string
          name: string
          organization_id: string | null
          provider_key: string
          source_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_url?: string | null
          configuration?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          id?: string
          name: string
          organization_id?: string | null
          provider_key: string
          source_type?: string
          updated_at?: string
        }
        Update: {
          base_url?: string | null
          configuration?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          id?: string
          name?: string
          organization_id?: string | null
          provider_key?: string
          source_type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "prospecting_sources_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      prospects: {
        Row: {
          address: string | null
          canonical_url: string | null
          city: string | null
          content_hash: string
          county: string | null
          created_at: string
          currency: string | null
          description: string | null
          duplicate_group_id: string | null
          duplicate_of_id: string | null
          external_id: string | null
          extraction_confidence: number | null
          features: NonNullable<Json>
          first_seen_at: string
          floor: number | null
          id: string
          images: NonNullable<Json>
          imported_contact_id: string | null
          imported_lead_id: string | null
          last_seen_at: string
          normalized_hash: string
          opportunity_score: number
          organization_id: string
          price: number | null
          property_type: string | null
          published_at: string | null
          raw_metadata: NonNullable<Json>
          relevance_score: number
          rooms: number | null
          run_id: string | null
          score_breakdown: NonNullable<Json>
          search_id: string | null
          seller_confidence: number | null
          seller_name: string | null
          seller_phone: string | null
          seller_type: string
          source_id: string | null
          source_url: string | null
          status: string
          surface_built: number | null
          surface_useful: number | null
          title: string
          total_floors: number | null
          transaction_type: string | null
          updated_at: string
          year_built: number | null
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          canonical_url?: string | null
          city?: string | null
          content_hash: string
          county?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          duplicate_group_id?: string | null
          duplicate_of_id?: string | null
          external_id?: string | null
          extraction_confidence?: number | null
          features?: NonNullable<Json>
          first_seen_at?: string
          floor?: number | null
          id?: string
          images?: NonNullable<Json>
          imported_contact_id?: string | null
          imported_lead_id?: string | null
          last_seen_at?: string
          normalized_hash: string
          opportunity_score?: number
          organization_id: string
          price?: number | null
          property_type?: string | null
          published_at?: string | null
          raw_metadata?: NonNullable<Json>
          relevance_score?: number
          rooms?: number | null
          run_id?: string | null
          score_breakdown?: NonNullable<Json>
          search_id?: string | null
          seller_confidence?: number | null
          seller_name?: string | null
          seller_phone?: string | null
          seller_type?: string
          source_id?: string | null
          source_url?: string | null
          status?: string
          surface_built?: number | null
          surface_useful?: number | null
          title: string
          total_floors?: number | null
          transaction_type?: string | null
          updated_at?: string
          year_built?: number | null
          zone?: string | null
        }
        Update: {
          address?: string | null
          canonical_url?: string | null
          city?: string | null
          content_hash?: string
          county?: string | null
          created_at?: string
          currency?: string | null
          description?: string | null
          duplicate_group_id?: string | null
          duplicate_of_id?: string | null
          external_id?: string | null
          extraction_confidence?: number | null
          features?: NonNullable<Json>
          first_seen_at?: string
          floor?: number | null
          id?: string
          images?: NonNullable<Json>
          imported_contact_id?: string | null
          imported_lead_id?: string | null
          last_seen_at?: string
          normalized_hash?: string
          opportunity_score?: number
          organization_id?: string
          price?: number | null
          property_type?: string | null
          published_at?: string | null
          raw_metadata?: NonNullable<Json>
          relevance_score?: number
          rooms?: number | null
          run_id?: string | null
          score_breakdown?: NonNullable<Json>
          search_id?: string | null
          seller_confidence?: number | null
          seller_name?: string | null
          seller_phone?: string | null
          seller_type?: string
          source_id?: string | null
          source_url?: string | null
          status?: string
          surface_built?: number | null
          surface_useful?: number | null
          title?: string
          total_floors?: number | null
          transaction_type?: string | null
          updated_at?: string
          year_built?: number | null
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "prospects_duplicate_of_id_fkey"
            columns: ["duplicate_of_id"]
            isOneToOne: false
            referencedRelation: "prospects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospects_imported_contact_id_fkey"
            columns: ["imported_contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospects_imported_lead_id_fkey"
            columns: ["imported_lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospects_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "prospecting_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospects_search_id_fkey"
            columns: ["search_id"]
            isOneToOne: false
            referencedRelation: "prospecting_searches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "prospects_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "prospecting_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      public_statistics_cache: {
        Row: {
          data: NonNullable<Json>
          id: boolean
          refreshed_at: string
        }
        ComputedFields: never
        Insert: {
          data: NonNullable<Json>
          id?: boolean
          refreshed_at?: string
        }
        Update: {
          data?: NonNullable<Json>
          id?: boolean
          refreshed_at?: string
        }
        Relationships: []
      }
      rate_limit_hits: {
        Row: {
          bucket: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          id?: string
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      requests: {
        Row: {
          areas: string[]
          assigned_to: string | null
          budget_max: number | null
          budget_min: number | null
          cities: string[]
          contact_id: string | null
          created_at: string
          created_by: string | null
          currency: string
          features: string[]
          floor_preference: string | null
          furnished: boolean | null
          id: string
          kind: Database["public"]["Enums"]["request_kind"]
          notes: string | null
          organization_id: string
          pets_allowed: boolean | null
          priority: string
          property_type: string | null
          rooms_max: number | null
          rooms_min: number | null
          source: string | null
          status: string
          surface_min: number | null
          term: string | null
          title: string
          updated_at: string
          updated_by: string | null
          wants_balcony: boolean | null
          wants_parking: boolean | null
        }
        ComputedFields: never
        Insert: {
          areas?: string[]
          assigned_to?: string | null
          budget_max?: number | null
          budget_min?: number | null
          cities?: string[]
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          features?: string[]
          floor_preference?: string | null
          furnished?: boolean | null
          id?: string
          kind?: Database["public"]["Enums"]["request_kind"]
          notes?: string | null
          organization_id: string
          pets_allowed?: boolean | null
          priority?: string
          property_type?: string | null
          rooms_max?: number | null
          rooms_min?: number | null
          source?: string | null
          status?: string
          surface_min?: number | null
          term?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          wants_balcony?: boolean | null
          wants_parking?: boolean | null
        }
        Update: {
          areas?: string[]
          assigned_to?: string | null
          budget_max?: number | null
          budget_min?: number | null
          cities?: string[]
          contact_id?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          features?: string[]
          floor_preference?: string | null
          furnished?: boolean | null
          id?: string
          kind?: Database["public"]["Enums"]["request_kind"]
          notes?: string | null
          organization_id?: string
          pets_allowed?: boolean | null
          priority?: string
          property_type?: string | null
          rooms_max?: number | null
          rooms_min?: number | null
          source?: string | null
          status?: string
          surface_min?: number | null
          term?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          wants_balcony?: boolean | null
          wants_parking?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "requests_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_access_agents: {
        Row: {
          granted_at: string
          granted_by: string | null
          organization_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          granted_by?: string | null
          organization_id: string
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_access_agents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_access_agents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_access_settings: {
        Row: {
          mode: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          mode?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          mode?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservation_access_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_counties: {
        Row: {
          active: boolean
          county_code: number
          created_at: string
          id: string
          name: string
          normalized_name: string | null
          nuts_code: string | null
          region_code: number | null
          siruta_code: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          county_code: number
          created_at?: string
          id?: string
          name: string
          normalized_name?: never
          nuts_code?: string | null
          region_code?: number | null
          siruta_code: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          county_code?: number
          created_at?: string
          id?: string
          name?: string
          normalized_name?: never
          nuts_code?: string | null
          region_code?: number | null
          siruta_code?: number
          updated_at?: string
        }
        Relationships: []
      }
      ro_localities: {
        Row: {
          active: boolean
          county_id: string
          county_siruta_code: number
          created_at: string
          id: string
          latitude: number | null
          longitude: number | null
          medium: string | null
          name: string
          normalized_name: string | null
          parent_siruta_code: number
          postal_code: string | null
          siruta_code: number
          type: string
          type_code: number
          uat_id: string
          uat_siruta_code: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          county_id: string
          county_siruta_code: number
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          medium?: string | null
          name: string
          normalized_name?: never
          parent_siruta_code: number
          postal_code?: string | null
          siruta_code: number
          type: string
          type_code: number
          uat_id: string
          uat_siruta_code: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          county_id?: string
          county_siruta_code?: number
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          medium?: string | null
          name?: string
          normalized_name?: never
          parent_siruta_code?: number
          postal_code?: string | null
          siruta_code?: number
          type?: string
          type_code?: number
          uat_id?: string
          uat_siruta_code?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ro_localities_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "ro_counties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ro_localities_uat_id_fkey"
            columns: ["uat_id"]
            isOneToOne: false
            referencedRelation: "ro_uats"
            referencedColumns: ["id"]
          },
        ]
      }
      ro_nomenclature_meta: {
        Row: {
          counties_count: number
          created_at: string
          id: string
          imported_at: string
          localities_count: number
          source_url: string | null
          uats_count: number
          updated_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          counties_count?: number
          created_at?: string
          id: string
          imported_at?: string
          localities_count?: number
          source_url?: string | null
          uats_count?: number
          updated_at?: string
          version: string
        }
        Update: {
          counties_count?: number
          created_at?: string
          id?: string
          imported_at?: string
          localities_count?: number
          source_url?: string | null
          uats_count?: number
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      ro_uats: {
        Row: {
          active: boolean
          county_id: string
          county_siruta_code: number
          created_at: string
          id: string
          latitude: number | null
          longitude: number | null
          medium: string | null
          name: string
          normalized_name: string | null
          parent_siruta_code: number | null
          postal_code: string | null
          siruta_code: number
          type: string
          type_code: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          county_id: string
          county_siruta_code: number
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          medium?: string | null
          name: string
          normalized_name?: never
          parent_siruta_code?: number | null
          postal_code?: string | null
          siruta_code: number
          type: string
          type_code: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          county_id?: string
          county_siruta_code?: number
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          medium?: string | null
          name?: string
          normalized_name?: never
          parent_siruta_code?: number | null
          postal_code?: string | null
          siruta_code?: number
          type?: string
          type_code?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ro_uats_county_id_fkey"
            columns: ["county_id"]
            isOneToOne: false
            referencedRelation: "ro_counties"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_views: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          id: string
          module: string
          name: string
          organization_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          module: string
          name: string
          organization_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          module?: string
          name?: string
          organization_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_views_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      seo_indexnow_lock: {
        Row: {
          held_until: string
          id: boolean
        }
        ComputedFields: never
        Insert: {
          held_until?: string
          id?: boolean
        }
        Update: {
          held_until?: string
          id?: boolean
        }
        Relationships: []
      }
      seo_indexnow_offer_queue: {
        Row: {
          enqueued_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          enqueued_at?: string
          url: string
        }
        Update: {
          enqueued_at?: string
          url?: string
        }
        Relationships: []
      }
      seo_indexnow_receipts: {
        Row: {
          revision: string
          sent_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          revision: string
          sent_at?: string
          url: string
        }
        Update: {
          revision?: string
          sent_at?: string
          url?: string
        }
        Relationships: []
      }
      seo_indexnow_requests: {
        Row: {
          created_at: string
          request_id: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          request_id: number
        }
        Update: {
          created_at?: string
          request_id?: number
        }
        Relationships: []
      }
      site_feed_access_logs: {
        Row: {
          created_at: string
          detail: string | null
          endpoint: string
          id: string
          items: number | null
          method: string
          organization_id: string | null
          status: number
          token_prefix: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          endpoint: string
          id?: string
          items?: number | null
          method: string
          organization_id?: string | null
          status: number
          token_prefix?: string | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          endpoint?: string
          id?: string
          items?: number | null
          method?: string
          organization_id?: string | null
          status?: number
          token_prefix?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_feed_access_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      site_feed_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          last_used_at: string | null
          name: string
          organization_id: string
          request_count: number
          revoked_at: string | null
          scope: string
          token_encrypted: string | null
          token_hash: string
          token_prefix: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_used_at?: string | null
          name?: string
          organization_id: string
          request_count?: number
          revoked_at?: string | null
          scope?: string
          token_encrypted?: string | null
          token_hash: string
          token_prefix: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_used_at?: string | null
          name?: string
          organization_id?: string
          request_count?: number
          revoked_at?: string | null
          scope?: string
          token_encrypted?: string | null
          token_hash?: string
          token_prefix?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "site_feed_tokens_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      site_feed_visit_events: {
        Row: {
          created_at: string
          event_id: string
          identity_key: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id: string
          identity_key: string
          organization_id: string
        }
        Update: {
          created_at?: string
          event_id?: string
          identity_key?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_feed_visit_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      site_feed_visits: {
        Row: {
          created_at: string
          id: string
          occurred_on: string
          organization_id: string
          property_id: string
          source: string | null
          updated_at: string
          views: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          occurred_on?: string
          organization_id: string
          property_id: string
          source?: string | null
          updated_at?: string
          views?: number
        }
        Update: {
          created_at?: string
          id?: string
          occurred_on?: string
          organization_id?: string
          property_id?: string
          source?: string | null
          updated_at?: string
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "site_feed_visits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_feed_visits_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      social_requests: {
        Row: {
          author_name: string | null
          budget_max: number | null
          budget_min: number | null
          city: string | null
          county: string | null
          currency: string | null
          external_id: string
          first_seen_at: string
          group_name: string | null
          id: string
          phone: string | null
          posted_at: string | null
          property_type: string | null
          publisher_type: string | null
          rooms: number | null
          source: string
          text: string | null
          transaction_type: string | null
          updated_at: string
          url: string | null
          zone: string | null
          zones: string[]
        }
        ComputedFields: never
        Insert: {
          author_name?: string | null
          budget_max?: number | null
          budget_min?: number | null
          city?: string | null
          county?: string | null
          currency?: string | null
          external_id: string
          first_seen_at?: string
          group_name?: string | null
          id?: string
          phone?: string | null
          posted_at?: string | null
          property_type?: string | null
          publisher_type?: string | null
          rooms?: number | null
          source: string
          text?: string | null
          transaction_type?: string | null
          updated_at?: string
          url?: string | null
          zone?: string | null
          zones?: string[]
        }
        Update: {
          author_name?: string | null
          budget_max?: number | null
          budget_min?: number | null
          city?: string | null
          county?: string | null
          currency?: string | null
          external_id?: string
          first_seen_at?: string
          group_name?: string | null
          id?: string
          phone?: string | null
          posted_at?: string | null
          property_type?: string | null
          publisher_type?: string | null
          rooms?: number | null
          source?: string
          text?: string | null
          transaction_type?: string | null
          updated_at?: string
          url?: string | null
          zone?: string | null
          zones?: string[]
        }
        Relationships: []
      }
      social_temp_files: {
        Row: {
          created_at: string
          organization_id: string
          path: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          organization_id: string
          path: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          path?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_temp_files_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      storia_development_jobs: {
        Row: {
          created_at: string
          development_id: string
          id: string
          last_error: string | null
          not_before: string | null
          operation: string
          organization_id: string
          republish_batch_id: string | null
          requested_by: string | null
          requeued_at: string | null
          status: string
          unit_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          development_id: string
          id?: string
          last_error?: string | null
          not_before?: string | null
          operation: string
          organization_id: string
          republish_batch_id?: string | null
          requested_by?: string | null
          requeued_at?: string | null
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          development_id?: string
          id?: string
          last_error?: string | null
          not_before?: string | null
          operation?: string
          organization_id?: string
          republish_batch_id?: string | null
          requested_by?: string | null
          requeued_at?: string | null
          status?: string
          unit_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "storia_development_jobs_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_development_jobs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_development_jobs_republish_batch_id_fkey"
            columns: ["republish_batch_id"]
            isOneToOne: false
            referencedRelation: "portal_republish_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_development_jobs_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "storia_development_units"
            referencedColumns: ["id"]
          },
        ]
      }
      storia_development_units: {
        Row: {
          connection_id: string | null
          development_id: string
          external_uuid: string | null
          id: string
          last_error: string | null
          last_event_at: string | null
          old_agency_uuid: string | null
          old_withdrawn_at: string | null
          organization_id: string
          property_id: string
          public_url: string | null
          status: string
          transaction_kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          connection_id?: string | null
          development_id: string
          external_uuid?: string | null
          id?: string
          last_error?: string | null
          last_event_at?: string | null
          old_agency_uuid?: string | null
          old_withdrawn_at?: string | null
          organization_id: string
          property_id: string
          public_url?: string | null
          status?: string
          transaction_kind: string
          updated_at?: string
        }
        Update: {
          connection_id?: string | null
          development_id?: string
          external_uuid?: string | null
          id?: string
          last_error?: string | null
          last_event_at?: string | null
          old_agency_uuid?: string | null
          old_withdrawn_at?: string | null
          organization_id?: string
          property_id?: string
          public_url?: string | null
          status?: string
          transaction_kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "storia_development_units_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "portal_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_development_units_development_id_fkey"
            columns: ["development_id"]
            isOneToOne: false
            referencedRelation: "developments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_development_units_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_development_units_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      storia_promotion_requests: {
        Row: {
          created_at: string
          duration_days: number | null
          finished_at: string | null
          id: string
          idempotency_key: string
          organization_id: string
          promotion_code: string
          requested_by: string
          skipped: NonNullable<Json>
          status: string
          stop_reason: string | null
          stopped_by: string | null
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_days?: number | null
          finished_at?: string | null
          id?: string
          idempotency_key: string
          organization_id: string
          promotion_code: string
          requested_by: string
          skipped?: NonNullable<Json>
          status?: string
          stop_reason?: string | null
          stopped_by?: string | null
          total?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          duration_days?: number | null
          finished_at?: string | null
          id?: string
          idempotency_key?: string
          organization_id?: string
          promotion_code?: string
          requested_by?: string
          skipped?: NonNullable<Json>
          status?: string
          stop_reason?: string | null
          stopped_by?: string | null
          total?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "storia_promotion_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      storia_promotion_settings: {
        Row: {
          agents_can_promote: boolean
          created_at: string
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          agents_can_promote?: boolean
          created_at?: string
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          agents_can_promote?: boolean
          created_at?: string
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "storia_promotion_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      storia_unit_promotions: {
        Row: {
          advert_uuid: string
          attempts: number
          counted: boolean
          created_at: string
          duration_days: number | null
          expires_at: string | null
          id: string
          last_event_at: string | null
          lease_until: string | null
          message: string | null
          not_before: string | null
          olx_id: string | null
          olx_url: string | null
          organization_id: string
          promotion_code: string
          property_id: string
          request_id: string | null
          requested_by: string | null
          retries: number
          started_at: string | null
          status: string
          transaction_id: string | null
          unit_id: string
          updated_at: string
          vas_uuid: string | null
          verify: boolean
        }
        ComputedFields: never
        Insert: {
          advert_uuid: string
          attempts?: number
          counted?: boolean
          created_at?: string
          duration_days?: number | null
          expires_at?: string | null
          id?: string
          last_event_at?: string | null
          lease_until?: string | null
          message?: string | null
          not_before?: string | null
          olx_id?: string | null
          olx_url?: string | null
          organization_id: string
          promotion_code: string
          property_id: string
          request_id?: string | null
          requested_by?: string | null
          retries?: number
          started_at?: string | null
          status: string
          transaction_id?: string | null
          unit_id: string
          updated_at?: string
          vas_uuid?: string | null
          verify?: boolean
        }
        Update: {
          advert_uuid?: string
          attempts?: number
          counted?: boolean
          created_at?: string
          duration_days?: number | null
          expires_at?: string | null
          id?: string
          last_event_at?: string | null
          lease_until?: string | null
          message?: string | null
          not_before?: string | null
          olx_id?: string | null
          olx_url?: string | null
          organization_id?: string
          promotion_code?: string
          property_id?: string
          request_id?: string | null
          requested_by?: string | null
          retries?: number
          started_at?: string | null
          status?: string
          transaction_id?: string | null
          unit_id?: string
          updated_at?: string
          vas_uuid?: string | null
          verify?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "storia_unit_promotions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_unit_promotions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "storia_promotion_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "storia_unit_promotions_unit_id_fkey"
            columns: ["unit_id"]
            isOneToOne: false
            referencedRelation: "storia_development_units"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_cron_runs: {
        Row: {
          error: string | null
          id: string
          ok: boolean
          ran_at: string
          result: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          error?: string | null
          id?: string
          ok?: boolean
          ran_at?: string
          result?: NonNullable<Json>
        }
        Update: {
          error?: string | null
          id?: string
          ok?: boolean
          ran_at?: string
          result?: NonNullable<Json>
        }
        Relationships: []
      }
      subscription_requests: {
        Row: {
          id: string
          note: string | null
          organization_id: string
          plan: string
          rejection_reason: string | null
          requested_at: string
          requested_by: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          term: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          note?: string | null
          organization_id: string
          plan: string
          rejection_reason?: string | null
          requested_at?: string
          requested_by: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          term: string
        }
        Update: {
          id?: string
          note?: string | null
          organization_id?: string
          plan?: string
          rejection_reason?: string | null
          requested_at?: string
          requested_by?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          term?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      support_ticket_messages: {
        Row: {
          body: string
          created_at: string
          id: string
          is_internal_note: boolean
          is_staff: boolean
          sender_id: string | null
          ticket_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          is_internal_note?: boolean
          is_staff?: boolean
          sender_id?: string | null
          ticket_id: string
          updated_at?: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          is_internal_note?: boolean
          is_staff?: boolean
          sender_id?: string | null
          ticket_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_ticket_messages_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "support_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          category: string
          context_path: string | null
          created_at: string
          created_by: string
          id: string
          last_message_at: string
          last_reply_by_staff: boolean
          organization_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: string
          subject: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          context_path?: string | null
          created_at?: string
          created_by: string
          id?: string
          last_message_at?: string
          last_reply_by_staff?: boolean
          organization_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          subject: string
          updated_at?: string
        }
        Update: {
          category?: string
          context_path?: string | null
          created_at?: string
          created_by?: string
          id?: string
          last_message_at?: string
          last_reply_by_staff?: boolean
          organization_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_habi_looks: {
        Row: {
          chosen_at: string
          color: string | null
          face: string | null
          model: string | null
          name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chosen_at?: string
          color?: string | null
          face?: string | null
          model?: string | null
          name?: string | null
          user_id: string
        }
        Update: {
          chosen_at?: string
          color?: string | null
          face?: string | null
          model?: string | null
          name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_habi_looks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_notes: {
        Row: {
          content: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          content?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          organization_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id?: string | null
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      video_music_tracks: {
        Row: {
          active: boolean
          artist: string | null
          certificate_path: string | null
          content_id_checked: boolean
          created_at: string
          created_by: string | null
          duration_sec: number | null
          file_size_bytes: number | null
          id: string
          license: string
          original_filename: string | null
          position: number
          source_url: string
          storage_path: string
          style: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          artist?: string | null
          certificate_path?: string | null
          content_id_checked?: boolean
          created_at?: string
          created_by?: string | null
          duration_sec?: number | null
          file_size_bytes?: number | null
          id?: string
          license?: string
          original_filename?: string | null
          position?: number
          source_url: string
          storage_path: string
          style: string
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          artist?: string | null
          certificate_path?: string | null
          content_id_checked?: boolean
          created_at?: string
          created_by?: string | null
          duration_sec?: number | null
          file_size_bytes?: number | null
          id?: string
          license?: string
          original_filename?: string | null
          position?: number
          source_url?: string
          storage_path?: string
          style?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      video_narrations: {
        Row: {
          created_at: string
          created_by: string
          duration_sec: number
          error: string | null
          id: string
          model: string
          organization_id: string
          prediction_id: string | null
          property_id: string
          request_key: string
          status: string
          storage_path: string | null
          text: string
          usage_event_id: string | null
          voice: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          duration_sec: number
          error?: string | null
          id?: string
          model: string
          organization_id: string
          prediction_id?: string | null
          property_id: string
          request_key: string
          status?: string
          storage_path?: string | null
          text: string
          usage_event_id?: string | null
          voice: string
        }
        Update: {
          created_at?: string
          created_by?: string
          duration_sec?: number
          error?: string | null
          id?: string
          model?: string
          organization_id?: string
          prediction_id?: string | null
          property_id?: string
          request_key?: string
          status?: string
          storage_path?: string | null
          text?: string
          usage_event_id?: string | null
          voice?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_narrations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_narrations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_narrations_usage_event_id_fkey"
            columns: ["usage_event_id"]
            isOneToOne: false
            referencedRelation: "ai_usage_events"
            referencedColumns: ["id"]
          },
        ]
      }
      vumsi_accounts: {
        Row: {
          checked_at: string
          company_type_synced_at: string | null
          external_id: string
          kind: string
          organization_id: string
          vumsi_uuid: string | null
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          company_type_synced_at?: string | null
          external_id: string
          kind: string
          organization_id: string
          vumsi_uuid?: string | null
        }
        Update: {
          checked_at?: string
          company_type_synced_at?: string | null
          external_id?: string
          kind?: string
          organization_id?: string
          vumsi_uuid?: string | null
        }
        Relationships: []
      }
      vumsi_category_mappings: {
        Row: {
          category_id: number
          category_name: string | null
          confirmed_by: string | null
          habitoo_kind: string
          transaction: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: number
          category_name?: string | null
          confirmed_by?: string | null
          habitoo_kind: string
          transaction: string
          updated_at?: string
        }
        Update: {
          category_id?: number
          category_name?: string | null
          confirmed_by?: string | null
          habitoo_kind?: string
          transaction?: string
          updated_at?: string
        }
        Relationships: []
      }
      vumsi_city_cache: {
        Row: {
          city_id: number
          city_name: string | null
          locality_key: string
          resolved_at: string
          source: string
        }
        ComputedFields: never
        Insert: {
          city_id: number
          city_name?: string | null
          locality_key: string
          resolved_at?: string
          source: string
        }
        Update: {
          city_id?: number
          city_name?: string | null
          locality_key?: string
          resolved_at?: string
          source?: string
        }
        Relationships: []
      }
      vumsi_listings: {
        Row: {
          deleted_at: string | null
          expires_at: string | null
          external_id: string
          images: NonNullable<Json>
          organization_id: string
          property_id: string
          public_url: string | null
          status: number | null
          status_checked_at: string | null
          transaction: string
          updated_at: string
          vumsi_uuid: string | null
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string | null
          expires_at?: string | null
          external_id: string
          images?: NonNullable<Json>
          organization_id: string
          property_id: string
          public_url?: string | null
          status?: number | null
          status_checked_at?: string | null
          transaction: string
          updated_at?: string
          vumsi_uuid?: string | null
        }
        Update: {
          deleted_at?: string | null
          expires_at?: string | null
          external_id?: string
          images?: NonNullable<Json>
          organization_id?: string
          property_id?: string
          public_url?: string | null
          status?: number | null
          status_checked_at?: string | null
          transaction?: string
          updated_at?: string
          vumsi_uuid?: string | null
        }
        Relationships: []
      }
      vumsi_nomenclature_snapshots: {
        Row: {
          attributes: NonNullable<Json>
          categories: NonNullable<Json>
          counts: NonNullable<Json>
          id: string
          reference: NonNullable<Json>
          synced_at: string
          synced_by: string | null
        }
        ComputedFields: never
        Insert: {
          attributes?: NonNullable<Json>
          categories?: NonNullable<Json>
          counts?: NonNullable<Json>
          id?: string
          reference?: NonNullable<Json>
          synced_at?: string
          synced_by?: string | null
        }
        Update: {
          attributes?: NonNullable<Json>
          categories?: NonNullable<Json>
          counts?: NonNullable<Json>
          id?: string
          reference?: NonNullable<Json>
          synced_at?: string
          synced_by?: string | null
        }
        Relationships: []
      }
      vumsi_type_mappings: {
        Row: {
          confirmed_by: string | null
          transaction: string
          type_label: string | null
          type_value: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confirmed_by?: string | null
          transaction: string
          type_label?: string | null
          type_value: number
          updated_at?: string
        }
        Update: {
          confirmed_by?: string | null
          transaction?: string
          type_label?: string | null
          type_value?: number
          updated_at?: string
        }
        Relationships: []
      }
      watermark_prepare_jobs: {
        Row: {
          attempts: number
          created_at: string
          last_error: string | null
          locked_until: string | null
          organization_id: string
          property_id: string
          ready_count: number
          status: string
          total_count: number
          unsupported_paths: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          locked_until?: string | null
          organization_id: string
          property_id: string
          ready_count?: number
          status?: string
          total_count?: number
          unsupported_paths?: string[]
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          last_error?: string | null
          locked_until?: string | null
          organization_id?: string
          property_id?: string
          ready_count?: number
          status?: string
          total_count?: number
          unsupported_paths?: string[]
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_connections: {
        Row: {
          business_token_enc: string | null
          connected_at: string | null
          created_at: string
          disconnected_at: string | null
          display_name: string | null
          display_phone_number: string | null
          gateway_session_id: string | null
          id: string
          last_error: string | null
          last_error_at: string | null
          organization_id: string
          phone_number_id: string | null
          provider: string
          status: string
          updated_at: string
          user_id: string
          waba_id: string | null
        }
        ComputedFields: never
        Insert: {
          business_token_enc?: string | null
          connected_at?: string | null
          created_at?: string
          disconnected_at?: string | null
          display_name?: string | null
          display_phone_number?: string | null
          gateway_session_id?: string | null
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          organization_id: string
          phone_number_id?: string | null
          provider?: string
          status?: string
          updated_at?: string
          user_id: string
          waba_id?: string | null
        }
        Update: {
          business_token_enc?: string | null
          connected_at?: string | null
          created_at?: string
          disconnected_at?: string | null
          display_name?: string | null
          display_phone_number?: string | null
          gateway_session_id?: string | null
          id?: string
          last_error?: string | null
          last_error_at?: string | null
          organization_id?: string
          phone_number_id?: string | null
          provider?: string
          status?: string
          updated_at?: string
          user_id?: string
          waba_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          body: string | null
          client_message_id: string | null
          connection_id: string
          contact_id: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string | null
          delivered_at: string | null
          direction: string
          failed_at: string | null
          id: string
          message_type: string | null
          organization_id: string
          origin: string
          payload: Json | null
          read_at: string | null
          read_by_agent_at: string | null
          sent_at: string | null
          status: string
          status_errors: Json | null
          template_name: string | null
          updated_at: string
          user_id: string
          wa_message_id: string
          wa_timestamp: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          client_message_id?: string | null
          connection_id: string
          contact_id?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          delivered_at?: string | null
          direction: string
          failed_at?: string | null
          id?: string
          message_type?: string | null
          organization_id: string
          origin: string
          payload?: Json | null
          read_at?: string | null
          read_by_agent_at?: string | null
          sent_at?: string | null
          status?: string
          status_errors?: Json | null
          template_name?: string | null
          updated_at?: string
          user_id: string
          wa_message_id: string
          wa_timestamp?: string | null
        }
        Update: {
          body?: string | null
          client_message_id?: string | null
          connection_id?: string
          contact_id?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string | null
          delivered_at?: string | null
          direction?: string
          failed_at?: string | null
          id?: string
          message_type?: string | null
          organization_id?: string
          origin?: string
          payload?: Json | null
          read_at?: string | null
          read_by_agent_at?: string | null
          sent_at?: string | null
          status?: string
          status_errors?: Json | null
          template_name?: string | null
          updated_at?: string
          user_id?: string
          wa_message_id?: string
          wa_timestamp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_messages_contact_id_fkey"
            columns: ["contact_id"]
            isOneToOne: false
            referencedRelation: "contacts"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_templates: {
        Row: {
          body_text: string | null
          category: string
          components: Json | null
          connection_id: string
          created_at: string
          footer_text: string | null
          id: string
          language: string
          meta_template_id: string | null
          name: string
          organization_id: string
          rejected_reason: string | null
          status: string
          updated_at: string
          user_id: string
          variable_count: number
          waba_id: string
        }
        ComputedFields: never
        Insert: {
          body_text?: string | null
          category: string
          components?: Json | null
          connection_id: string
          created_at?: string
          footer_text?: string | null
          id?: string
          language?: string
          meta_template_id?: string | null
          name: string
          organization_id: string
          rejected_reason?: string | null
          status?: string
          updated_at?: string
          user_id: string
          variable_count?: number
          waba_id: string
        }
        Update: {
          body_text?: string | null
          category?: string
          components?: Json | null
          connection_id?: string
          created_at?: string
          footer_text?: string | null
          id?: string
          language?: string
          meta_template_id?: string | null
          name?: string
          organization_id?: string
          rejected_reason?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          variable_count?: number
          waba_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_templates_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_webhook_events: {
        Row: {
          attempts: number
          body_sha256: string
          id: string
          last_attempt_at: string | null
          payload: NonNullable<Json>
          processed_at: string | null
          processing_error: string | null
          received_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body_sha256: string
          id?: string
          last_attempt_at?: string | null
          payload: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Update: {
          attempts?: number
          body_sha256?: string
          id?: string
          last_attempt_at?: string | null
          payload?: NonNullable<Json>
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
        }
        Relationships: []
      }
      workspace_sessions: {
        Row: {
          session_id: string
          updated_at: string
          user_id: string
          workspace: string
        }
        ComputedFields: never
        Insert: {
          session_id: string
          updated_at?: string
          user_id: string
          workspace: string
        }
        Update: {
          session_id?: string
          updated_at?: string
          user_id?: string
          workspace?: string
        }
        Relationships: []
      }
      youtube_connections: {
        Row: {
          channel_id: string | null
          channel_thumbnail: string | null
          channel_title: string | null
          connected_at: string | null
          connected_by: string | null
          created_at: string
          disconnected_at: string | null
          id: string
          organization_id: string
          refresh_token_enc: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_id?: string | null
          channel_thumbnail?: string | null
          channel_title?: string | null
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          organization_id: string
          refresh_token_enc?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          channel_id?: string | null
          channel_thumbnail?: string | null
          channel_title?: string | null
          connected_at?: string | null
          connected_by?: string | null
          created_at?: string
          disconnected_at?: string | null
          id?: string
          organization_id?: string
          refresh_token_enc?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "youtube_connections_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      zonata_listings: {
        Row: {
          expires_at: string | null
          external_id: string
          id: string
          last_checked_at: string | null
          organization_id: string
          property_id: string
          rejected_reason: string | null
          status: string
          transaction: string
          updated_at: string
          url: string | null
          zonata_id: string | null
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          external_id: string
          id?: string
          last_checked_at?: string | null
          organization_id: string
          property_id: string
          rejected_reason?: string | null
          status: string
          transaction: string
          updated_at?: string
          url?: string | null
          zonata_id?: string | null
        }
        Update: {
          expires_at?: string | null
          external_id?: string
          id?: string
          last_checked_at?: string | null
          organization_id?: string
          property_id?: string
          rejected_reason?: string | null
          status?: string
          transaction?: string
          updated_at?: string
          url?: string | null
          zonata_id?: string | null
        }
        Relationships: []
      }
      zonata_nomenclature_syncs: {
        Row: {
          changes: NonNullable<Json>
          counts: NonNullable<Json>
          id: string
          organization_id: string | null
          raw_categories: Json | null
          synced_at: string
          synced_by: string | null
        }
        ComputedFields: never
        Insert: {
          changes?: NonNullable<Json>
          counts?: NonNullable<Json>
          id?: string
          organization_id?: string | null
          raw_categories?: Json | null
          synced_at?: string
          synced_by?: string | null
        }
        Update: {
          changes?: NonNullable<Json>
          counts?: NonNullable<Json>
          id?: string
          organization_id?: string | null
          raw_categories?: Json | null
          synced_at?: string
          synced_by?: string | null
        }
        Relationships: []
      }
      zonata_subcategories: {
        Row: {
          active: boolean
          category_label: string | null
          category_slug: string
          fields: NonNullable<Json>
          subcategory_label: string | null
          subcategory_slug: string
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category_label?: string | null
          category_slug: string
          fields?: NonNullable<Json>
          subcategory_label?: string | null
          subcategory_slug: string
          synced_at?: string
        }
        Update: {
          active?: boolean
          category_label?: string | null
          category_slug?: string
          fields?: NonNullable<Json>
          subcategory_label?: string | null
          subcategory_slug?: string
          synced_at?: string
        }
        Relationships: []
      }
      zup_account_rate: {
        Row: {
          next_at: string
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          next_at?: string
          organization_id: string
        }
        Update: {
          next_at?: string
          organization_id?: string
        }
        Relationships: []
      }
      zup_listings: {
        Row: {
          attempted_at: string | null
          attempted_price: number | null
          attempted_title: string | null
          last_checked_at: string | null
          last_error: string | null
          organization_id: string
          pending_images: NonNullable<Json>
          photos: NonNullable<Json>
          property_id: string
          public_url: string | null
          slug: string | null
          status: string
          transaction: string
          updated_at: string
          zup_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string | null
          attempted_price?: number | null
          attempted_title?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          organization_id: string
          pending_images?: NonNullable<Json>
          photos?: NonNullable<Json>
          property_id: string
          public_url?: string | null
          slug?: string | null
          status?: string
          transaction: string
          updated_at?: string
          zup_id?: string | null
        }
        Update: {
          attempted_at?: string | null
          attempted_price?: number | null
          attempted_title?: string | null
          last_checked_at?: string | null
          last_error?: string | null
          organization_id?: string
          pending_images?: NonNullable<Json>
          photos?: NonNullable<Json>
          property_id?: string
          public_url?: string | null
          slug?: string | null
          status?: string
          transaction?: string
          updated_at?: string
          zup_id?: string | null
        }
        Relationships: []
      }
      zup_nomenclature: {
        Row: {
          id: number
          snapshot: NonNullable<Json>
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          id?: number
          snapshot?: NonNullable<Json>
          synced_at?: string
        }
        Update: {
          id?: number
          snapshot?: NonNullable<Json>
          synced_at?: string
        }
        Relationships: []
      }
      zup_nomenclature_syncs: {
        Row: {
          changes: NonNullable<Json>
          counts: NonNullable<Json>
          created_at: string
          created_by: string | null
          error_message: string | null
          id: string
          organization_id: string | null
          raw_responses: NonNullable<Json>
          success: boolean
        }
        ComputedFields: never
        Insert: {
          changes?: NonNullable<Json>
          counts?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          id?: string
          organization_id?: string | null
          raw_responses?: NonNullable<Json>
          success: boolean
        }
        Update: {
          changes?: NonNullable<Json>
          counts?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          error_message?: string | null
          id?: string
          organization_id?: string | null
          raw_responses?: NonNullable<Json>
          success?: boolean
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      account_deletion_apply_rest: {
        Args: {
          _actor: string
          _kind: string
          _mode: string
          _target: string
          _to_user: string
        }
        Returns: Json
      }
      account_deletion_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      account_deletion_claim: {
        Args: { _ttl_seconds?: number }
        Returns: {
          created_at: string
          created_by: string
          delete_target: boolean
          done: number
          errors: NonNullable<Json>
          failed: number
          finished_at: string | null
          id: string
          kind: string
          locked_until: string | null
          mode: string
          next_attempt_at: string | null
          phase: string
          reassign_to_user_id: string | null
          report: NonNullable<Json>
          started_at: string | null
          status: string
          target_id: string
          target_label: string | null
          total: number
        }[]
        SetofOptions: {
          from: "*"
          to: "account_deletion_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      account_deletion_move_property: {
        Args: { _actor: string; _property: string; _to_user: string }
        Returns: Json
      }
      account_deletion_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      account_self_deletion_cancel: {
        Args: { _actor: string; _id: string; _note: string }
        Returns: {
          agency_name: string | null
          cancel_note: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          confirm_email_at: string | null
          deadline_at: string
          email: string | null
          execute_after: string
          final_email_at: string | null
          finished_at: string | null
          full_name: string | null
          id: string
          job_id: string | null
          kind: string
          last_error: string | null
          organization_id: string | null
          previous_org_status: string | null
          previous_suspended_reason: string | null
          requested_at: string
          source: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "account_deletion_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      account_self_deletion_claim: {
        Args: { _heir: string; _id: string }
        Returns: {
          agency_name: string | null
          cancel_note: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          confirm_email_at: string | null
          deadline_at: string
          email: string | null
          execute_after: string
          final_email_at: string | null
          finished_at: string | null
          full_name: string | null
          id: string
          job_id: string | null
          kind: string
          last_error: string | null
          organization_id: string | null
          previous_org_status: string | null
          previous_suspended_reason: string | null
          requested_at: string
          source: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "account_deletion_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      account_self_deletion_heir: { Args: { _user: string }; Returns: string }
      account_self_deletion_kind: { Args: { _user: string }; Returns: string }
      account_self_deletion_open: {
        Args: {
          _deadline_days: number
          _execute_days: number
          _id: string
          _kind: string
          _user: string
        }
        Returns: {
          agency_name: string | null
          cancel_note: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          confirm_email_at: string | null
          deadline_at: string
          email: string | null
          execute_after: string
          final_email_at: string | null
          finished_at: string | null
          full_name: string | null
          id: string
          job_id: string | null
          kind: string
          last_error: string | null
          organization_id: string | null
          previous_org_status: string | null
          previous_suspended_reason: string | null
          requested_at: string
          source: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "account_deletion_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      acp_enrich_acquire: {
        Args: { _owner: string; _ttl_seconds: number }
        Returns: boolean
      }
      acp_enrich_pending: {
        Args: { _limit: number; _newest: boolean }
        Returns: {
          address: string | null
          balcony: boolean | null
          bathrooms: number | null
          city: string | null
          condition: string | null
          construction_year: number | null
          county: string | null
          created_at: string
          currency: string | null
          dedupe_reasons: NonNullable<Json>
          dedupe_score: number | null
          dedupe_status: string
          description: string | null
          disappeared_at: string | null
          district: string | null
          features: NonNullable<Json>
          first_seen_at: string
          floor: number | null
          furnished: boolean | null
          id: string
          identity_hash: string | null
          image_url: string | null
          images: Json | null
          import_provider: string | null
          initial_price: number | null
          is_private: boolean | null
          last_import_run_id: string | null
          last_seen_at: string
          latitude: number | null
          longitude: number | null
          market_entity_id: string | null
          neighborhood: string | null
          normalized_address: string | null
          normalized_city: string | null
          normalized_county: string | null
          normalized_district: string | null
          normalized_neighborhood: string | null
          parking: boolean | null
          period: string | null
          price: number | null
          price_changes: number
          price_per_sqm: number | null
          property_type: string | null
          publisher_type: string | null
          raw_data: NonNullable<Json>
          rooms: number | null
          sector: string | null
          source: string
          source_listing_id: string | null
          status: string
          status_changes: number
          title: string | null
          total_area: number | null
          total_floors: number | null
          transaction_type: string | null
          updated_at: string
          url: string | null
          usable_area: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "market_listings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      acp_enrich_release: { Args: { _owner: string }; Returns: undefined }
      acquire_portal_operation_lock: {
        Args: {
          _lock_key: string
          _organization_id: string
          _owner_token: string
          _portal: string
          _ttl_seconds?: number
        }
        Returns: boolean
      }
      active_match_claim: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          created_at: string
          id: string
          locked_until: string | null
          organization_id: string
          property_id: string | null
          request_id: string | null
          status: string
          trigger: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "active_match_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_change_user_organization: {
        Args: { _new_org: string; _user_id: string }
        Returns: undefined
      }
      agency_announcement_audience: {
        Args: { _audience: string; _category: string; _org_ids: string[] }
        Returns: {
          email: string
          organization_id: string
          unsubscribed: boolean
          user_id: string
        }[]
      }
      agency_announcement_begin: { Args: { _id: string }; Returns: undefined }
      agency_announcement_claim: {
        Args: { _limit?: number }
        Returns: {
          announcement_id: string
          body: string
          button_label: string
          button_url: string
          category: string
          email: string
          recipient_id: string
          subject: string
          token: string
        }[]
      }
      agency_announcement_click: {
        Args: { _code: string; _count?: boolean; _index?: number }
        Returns: string
      }
      agency_announcement_counts: { Args: { _id: string }; Returns: Json }
      agency_announcement_delivery_event: {
        Args: {
          _at?: string
          _event_key: string
          _kind: string
          _provider_id: string
        }
        Returns: string
      }
      agency_announcement_file_editable: {
        Args: { _name: string }
        Returns: boolean
      }
      agency_announcement_finalize: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      agency_announcement_for_me: { Args: { _id: string }; Returns: Json }
      agency_announcement_hold: {
        Args: { _reason: string; _recipient_id: string }
        Returns: undefined
      }
      agency_announcement_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          audience: string
          category: string
          created_at: string
          failed: number
          finished_at: string
          id: string
          in_app: boolean
          pending: number
          scheduled_at: string
          sent: number
          skipped: number
          started_at: string
          status: string
          subject: string
          total: number
        }[]
      }
      agency_announcement_news_get: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      agency_announcement_news_set: {
        Args: { _enabled: boolean }
        Returns: boolean
      }
      agency_announcement_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      agency_announcement_preview: {
        Args: { _audience: string; _category: string; _org_ids: string[] }
        Returns: Json
      }
      agency_announcement_result: {
        Args: {
          _error?: string
          _ok: boolean
          _provider_id?: string
          _recipient_id: string
          _retryable?: boolean
        }
        Returns: undefined
      }
      agency_announcement_results: {
        Args: { _id: string }
        Returns: {
          accepted: number
          agency: string
          clicked: number
          clicked_at: string
          complained: number
          delivered: number
          failed: number
          organization_id: string
          pending: number
          recipients: number
          skipped: number
          unsubscribed: number
        }[]
      }
      agency_announcement_results_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted: number
          category: string
          clicked_agencies: number
          created_at: string
          delivered: number
          failed: number
          id: string
          scheduled_at: string
          started_at: string
          status: string
          subject: string
          total: number
          unsubscribed: number
        }[]
      }
      agency_announcement_retry_failed: {
        Args: { _id: string }
        Returns: number
      }
      agency_announcement_schedule: {
        Args: { _at: string; _id: string }
        Returns: undefined
      }
      agency_announcement_sections_ok: {
        Args: { _id: string; _s: Json }
        Returns: boolean
      }
      agency_announcement_send: { Args: { _id: string }; Returns: Json }
      agency_announcement_text_ok: {
        Args: { _max: number; _min: number; _v: Json }
        Returns: boolean
      }
      agency_announcement_unsubscribe: {
        Args: { _subscribe?: boolean; _token: string }
        Returns: boolean
      }
      agency_announcement_unsubscribe_from: {
        Args: { _code: string; _subscribe?: boolean; _token: string }
        Returns: boolean
      }
      agency_stats_inactive_reason: {
        Args: {
          _now?: string
          _status: string
          _subscription_expires_at: string
        }
        Returns: string
      }
      agent_can_create_development: { Args: { _org: string }; Returns: boolean }
      ai_consent_set: {
        Args: { _accept: boolean; _version: string }
        Returns: Json
      }
      ai_credit_limit: { Args: { p_org: string }; Returns: number }
      ai_credit_month: { Args: { p_at?: string }; Returns: string }
      ai_credit_refund_stale: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      ai_credit_reserve: {
        Args: {
          p_action: string
          p_org: string
          p_ref?: string
          p_user: string
        }
        Returns: string
      }
      ai_credit_settle: {
        Args: { p_id: string; p_success: boolean }
        Returns: undefined
      }
      ai_credit_settle_ref: {
        Args: { p_ref: string; p_success: boolean }
        Returns: undefined
      }
      ai_credit_usage: { Args: { p_org?: string }; Returns: Json }
      ai_credit_usage_all: {
        Args: Record<PropertyKey, never>
        Returns: {
          bonus: number
          credit_limit: number
          organization_id: string
          organization_name: string
          plan: string
          used: number
        }[]
      }
      ai_credit_used: {
        Args: { p_month: string; p_org: string }
        Returns: number
      }
      ai_find_properties: { Args: { _f: Json; _org: string }; Returns: Json }
      ai_media_monthly_usage: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      ai_muse_refusal: { Args: { _status: number }; Returns: Json }
      ai_muse_success: { Args: Record<PropertyKey, never>; Returns: undefined }
      align_development_units_location: {
        Args: { _development_id: string }
        Returns: number
      }
      approve_organization: { Args: { _org: string }; Returns: undefined }
      approve_registration_request: {
        Args: { _request_id: string }
        Returns: string
      }
      attach_development_units: {
        Args: { _detach?: boolean; _development: string; _properties: string[] }
        Returns: undefined
      }
      attach_import_owner: {
        Args: {
          _org: string
          _owner: Json
          _property: string
          _site: string
          _source: string
          _user: string
        }
        Returns: string
      }
      audit_workspace: { Args: { _actor: string }; Returns: string }
      bootstrap_agency: {
        Args: {
          _agency_name: string
          _cui?: string
          _full_name: string
          _legal_name?: string
          _phone?: string
          _trade_registry_number?: string
        }
        Returns: string
      }
      can_access_acp_analysis: {
        Args: { _analysis_id: string }
        Returns: boolean
      }
      can_access_contact_identity: {
        Args: { _contact_id: string }
        Returns: boolean
      }
      can_access_contract: { Args: { _contract_id: string }; Returns: boolean }
      can_access_development: {
        Args: { _edit?: boolean; _id: string }
        Returns: boolean
      }
      can_access_ticket: { Args: { _ticket_id: string }; Returns: boolean }
      can_see_property_reports: {
        Args: { _property: string }
        Returns: boolean
      }
      cancel_portal_republish_batch: {
        Args: { _batch: string }
        Returns: number
      }
      cancel_subscription_request: {
        Args: { _request: string }
        Returns: undefined
      }
      canonical_listing_geography: {
        Args: {
          _city: string
          _county: string
          _neighborhood: string
          _title: string
          _zone: string
        }
        Returns: {
          city: string
          county: string
          neighborhood: string
          zone: string
        }[]
      }
      chat_directory: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          full_name: string
          last_seen_at: string
          organization_id: string
          organization_name: string
          user_id: string
        }[]
      }
      chat_email_arm: { Args: Record<PropertyKey, never>; Returns: undefined }
      chat_email_claim: {
        Args: Record<PropertyKey, never>
        Returns: {
          conversation_id: string
          message_count: number
          recipient_id: string
          sender_id: string
        }[]
      }
      chat_email_tick: { Args: Record<PropertyKey, never>; Returns: undefined }
      chat_is_platform_admin: { Args: { _user: string }; Returns: boolean }
      chat_my_conversations: {
        Args: Record<PropertyKey, never>
        Returns: {
          blocked_me: boolean
          conversation_id: string
          i_blocked: boolean
          last_message_at: string
          other_user_id: string
          unread: number
        }[]
      }
      chat_open_conversation: { Args: { _other: string }; Returns: string }
      chat_pair_allowed: { Args: { _a: string; _b: string }; Returns: boolean }
      chat_touch_presence: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      chat_user_eligible: { Args: { _user: string }; Returns: boolean }
      claim_collector_source: {
        Args: { _key: string; _ttl_seconds: number }
        Returns: {
          base_url: string
          config: NonNullable<Json>
          crawl_delay_ms: number
          created_at: string
          enabled: boolean
          id: string
          key: string
          label: string
          last_run_id: string | null
          locked_until: string | null
          max_pages_per_run: number
          notes: string | null
          robots_body: string | null
          robots_checked_at: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "collector_sources"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_development_clone_job: {
        Args: { _lease_seconds?: number }
        Returns: {
          attempts: number
          created_at: string
          current_item: Json | null
          development_id: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          operation: string
          organization_id: string
          processed: number
          property_ids: string[]
          requested_by: string
          result: NonNullable<Json>
          started_at: string | null
          status: string
          total: number
        }[]
        SetofOptions: {
          from: "*"
          to: "development_clone_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_development_portal_job: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          batch_transaction: string | null
          changes: Json | null
          created_at: string
          current_item: Json | null
          development_id: string
          enabled: boolean
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          organization_id: string
          portal_key: string
          processed: number
          property_ids: string[]
          requested_by: string
          result: NonNullable<Json>
          started_at: string | null
          status: string
          total: number
        }[]
        SetofOptions: {
          from: "*"
          to: "development_portal_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_due_portal_publish_schedules: {
        Args: { _lease_seconds: number; _limit: number }
        Returns: {
          created_at: string
          finished_at: string | null
          finished_by: string | null
          id: string
          locked_at: string | null
          organization_id: string
          portal_key: string
          promoted: boolean | null
          property_id: string
          reason: string | null
          requested_by: string
          scheduled_at: string
          status: string
          superadmin: boolean
        }[]
        SetofOptions: {
          from: "*"
          to: "portal_publish_schedules"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_lacheie_resend_job: {
        Args: { _job_id: string; _ttl_seconds: number }
        Returns: {
          cancel_requested: boolean
          created_at: string
          failed: number
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string | null
          organization_id: string
          sent: number
          started_at: string | null
          started_by: string | null
          status: string
          total: number
          updated_at: string
          write_rate: number
        }[]
        SetofOptions: {
          from: "*"
          to: "lacheie_resend_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_listing_image_jobs: {
        Args: { _batch_size: number; _lease_seconds: number }
        Returns: {
          attempts: number
          created_at: string
          id: string
          last_error: string | null
          listing_id: string
          locked_until: string | null
          position: number
          source_url: string
          status: string
          stored_url: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "listing_image_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_mva_initial_sync: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          claim_token: string | null
          created_at: string
          credential_hash: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          organization_id: string
          page: number
          pending_property_ids: string[]
          phase: string
          remote_listings: NonNullable<Json>
          remote_total: number | null
          requested_by: string
          withdrawal_cursor: number
          withdrawn: number
        }[]
        SetofOptions: {
          from: "*"
          to: "mva_initial_syncs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_mva_lead_delivery: {
        Args: { _credential_hash: string; _encrypted: string; _org: string }
        Returns: Json
      }
      claim_onboarding_guide: { Args: { p_guide_id: string }; Returns: boolean }
      claim_portal_bulk_property: {
        Args: { _job_id: string; _property_id: string; _ttl_seconds: number }
        Returns: {
          attempts: number
          created_at: string
          enabled: boolean
          finished_at: string | null
          id: string
          job_id: string
          locked_until: string | null
          max_attempts: number
          message: string | null
          next_attempt_at: string | null
          portal_key: string
          promoted: boolean | null
          property_id: string
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "portal_bulk_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_portal_publish_jobs: {
        Args: {
          _exclude_portals?: string[]
          _lease_seconds: number
          _limit: number
        }
        Returns: {
          attempts: number
          cancelled_at: string | null
          claim_token: string | null
          contact_update_requested_by: string | null
          created_at: string
          enabled: boolean
          finished_at: string | null
          followup_at: string | null
          id: string
          imobiliare_mode: string | null
          imobiliare_promotions: Json | null
          lacheie_image_limit_retry_of: string | null
          locked_at: string | null
          mva_sync_id: string | null
          mva_withdraw_idstr: string | null
          mva_withdraw_requested_at: string | null
          next_attempt_at: string
          next_choice_at: string | null
          next_choice_by: string | null
          next_choice_enabled: boolean | null
          next_choice_job: Json | null
          ofera_intent: string | null
          operation: string
          organization_id: string
          portal_key: string
          promoted: boolean | null
          property_id: string
          republish_batch_id: string | null
          requested_by: string
          result_action: string | null
          result_message: string | null
          result_ok: boolean | null
          status: string
          superadmin: boolean
          sync_existing: boolean
        }[]
        SetofOptions: {
          from: "*"
          to: "portal_publish_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_portal_relay_probe: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      claim_portal_slot_withdraw_job: {
        Args: { _job_id: string; _ttl_seconds: number }
        Returns: {
          cancel_requested: boolean
          created_at: string
          done: number
          failed: number
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string | null
          organization_id: string
          portal_key: string
          reason: string
          started_at: string | null
          started_by: string | null
          status: string
          total: number
        }[]
        SetofOptions: {
          from: "*"
          to: "portal_slot_withdraw_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_portal_status_withdraw_item: {
        Args: { _item_id: string; _ttl_seconds: number }
        Returns: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          max_attempts: number
          message: string | null
          next_attempt_at: string | null
          organization_id: string
          portal_key: string
          property_id: string
          reason: string
          requested_by: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "portal_status_withdraw_items"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_promotion_withdraw_job: {
        Args: { _job_id: string; _ttl_seconds: number }
        Returns: {
          cancel_requested: boolean
          created_at: string
          done: number
          failed: number
          finished_at: string | null
          id: string
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string | null
          organization_id: string
          portal_key: string
          reason: string
          started_at: string | null
          started_by: string | null
          status: string
          total: number
        }[]
        SetofOptions: {
          from: "*"
          to: "promotion_withdraw_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_property_import_images: {
        Args: { _batch_size: number; _lease_seconds: number }
        Returns: {
          attempts: number
          created_at: string
          id: string
          job_id: string
          last_error: string | null
          locked_until: string | null
          ordering: number
          property_id: string
          source_url: string
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "property_import_images"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_storia_development_job: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          development_id: string
          id: string
          last_error: string | null
          not_before: string | null
          operation: string
          organization_id: string
          republish_batch_id: string | null
          requested_by: string | null
          requeued_at: string | null
          status: string
          unit_id: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "storia_development_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_watermark_prepare_jobs: {
        Args: { _lease_seconds: number; _limit: number }
        Returns: {
          attempts: number
          created_at: string
          last_error: string | null
          locked_until: string | null
          organization_id: string
          property_id: string
          ready_count: number
          status: string
          total_count: number
          unsupported_paths: string[]
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "watermark_prepare_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      clone_properties_to_development: {
        Args: { _development_id: string; _property_ids: string[] }
        Returns: Json
      }
      close_stale_portal_bulk_jobs: { Args: { _org?: string }; Returns: number }
      close_stale_portal_publish_jobs: {
        Args: { _org?: string }
        Returns: number
      }
      close_stale_republish_batches: {
        Args: { _org?: string }
        Returns: number
      }
      close_stale_status_withdrawals: {
        Args: { _org?: string }
        Returns: number
      }
      collaboration_approximate_coords: {
        Args: { _lat: number; _lng: number; _seed: string }
        Returns: Record<string, unknown>
      }
      collaboration_auto_activate: {
        Args: { _actor: string; _org: string; _source: string }
        Returns: number
      }
      collaboration_block_set: {
        Args: { _blocked: boolean; _proposal_id: string }
        Returns: Json
      }
      collaboration_blocked_between: {
        Args: { _a: string; _b: string }
        Returns: boolean
      }
      collaboration_duplicate_of: {
        Args: { _property: string }
        Returns: string
      }
      collaboration_family_root: {
        Args: { _id: string; _parent: string }
        Returns: string
      }
      collaboration_import_image_done: {
        Args: { _image_id: string }
        Returns: number
      }
      collaboration_import_image_fail: {
        Args: { _error: string; _image_id: string }
        Returns: string
      }
      collaboration_import_images_claim: {
        Args: { _lease_seconds?: number; _limit?: number }
        Returns: {
          image_id: string
          source_path: string
          target_path: string
        }[]
      }
      collaboration_import_images_flush: {
        Args: { _import_id: string }
        Returns: number
      }
      collaboration_offer_key: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["properties"]["Row"],
            Database["public"]["Tables"]["properties"]["ComputedFields"]
          >
        }
        Returns: Record<string, unknown>
      }
      collaboration_offer_mark: {
        Args: { _base: string; _org: string }
        Returns: undefined
      }
      collaboration_offer_refresh: {
        Args: { _base: string; _org: string }
        Returns: undefined
      }
      collaboration_visible: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["properties"]["Row"],
            Database["public"]["Tables"]["properties"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      collaborator_offer_recipients: {
        Args: Record<PropertyKey, never>
        Returns: {
          agency_name: string
          email: string
          full_name: string
          phone: string
          user_id: string
        }[]
      }
      collector_arm: { Args: Record<PropertyKey, never>; Returns: undefined }
      collector_tick: { Args: Record<PropertyKey, never>; Returns: undefined }
      confirm_lead_ai_request: {
        Args: { _fields: string[]; _insight: string }
        Returns: string
      }
      contact_delete_links: {
        Args: { _ids: string[]; _org: string }
        Returns: {
          activities: number
          blocking_contract_id: string
          blocking_contract_status: string
          blocking_contract_title: string
          commissions: number
          contact_id: string
          contracts: number
          has_identity: boolean
          leads: number
          messages: number
          offers: number
          properties: number
          requests: number
        }[]
      }
      contact_delete_preview: {
        Args: { _ids: string[] }
        Returns: {
          activities: number
          blocking_contract_id: string
          blocking_contract_status: string
          blocking_contract_title: string
          contact_id: string
          contracts: number
          leads: number
          properties: number
          requests: number
        }[]
      }
      contact_delete_scope: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      contact_source_label: { Args: { _source: string }; Returns: string }
      contact_was_deleted: { Args: { _id: string }; Returns: boolean }
      contract_deletion_admin: { Args: { _org: string }; Returns: boolean }
      contract_is_deleted: { Args: { _contract_id: string }; Returns: boolean }
      contract_printed_number: {
        Args: { _number: number; _series: string }
        Returns: string
      }
      contract_soft_delete_apply: {
        Args: {
          _actor: string
          _contract_id: string
          _reason: string
          _requested_by: string
        }
        Returns: undefined
      }
      create_dynamic_feed_portal: {
        Args: {
          _key_hash: string
          _last4: string
          _logo: string
          _name: string
          _prefixes: string[]
          _propertybook?: boolean
          _public: boolean
          _reserved: string[]
          _reserved_prefixes: string[]
          _slug: string
          _website: string
          _xml: boolean
        }
        Returns: string
      }
      cron_nonce_claim: {
        Args: { _purpose: string; _token: string }
        Returns: boolean
      }
      cron_nonce_issue: { Args: { _purpose: string }; Returns: string }
      current_org: { Args: Record<PropertyKey, never>; Returns: string }
      decide_contract_deletion_request: {
        Args: { _approve: boolean; _note?: string; _request_id: string }
        Returns: undefined
      }
      delete_contacts: {
        Args: { _confirm_count?: number; _ids: string[] }
        Returns: Json
      }
      delete_contract: {
        Args: { _contract_id: string; _reason?: string }
        Returns: undefined
      }
      delete_development: { Args: { _id: string }; Returns: undefined }
      delete_lead: { Args: { _id: string }; Returns: string }
      delete_partner_portal: {
        Args: { _confirmation: string; _slug: string }
        Returns: Json
      }
      delete_property: { Args: { _id: string }; Returns: string }
      delete_property_images: {
        Args: { _image_ids: string[]; _property: string }
        Returns: string[]
      }
      development_clone_error_text: {
        Args: { _error: string }
        Returns: string
      }
      development_clone_job_advance: {
        Args: {
          _index: number
          _job_id: string
          _photo_errors: number
          _portal_skipped: Json
        }
        Returns: undefined
      }
      development_clone_job_close: {
        Args: { _error: string; _job_id: string }
        Returns: undefined
      }
      development_clone_job_fail: {
        Args: { _error: string; _job_id: string }
        Returns: string
      }
      development_clone_job_finish: {
        Args: { _error: string; _job_id: string }
        Returns: undefined
      }
      development_clone_job_release: {
        Args: { _job_id: string }
        Returns: undefined
      }
      development_clone_job_step: { Args: { _job_id: string }; Returns: Json }
      development_clone_kick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      development_clone_max_attempts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      development_clone_new_ids: {
        Args: { _development_id: string; _property_ids: string[] }
        Returns: string[]
      }
      development_clone_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      development_location_complete: {
        Args: { _city: string; _county: string; _lat: number; _lng: number }
        Returns: boolean
      }
      development_location_text: { Args: { _v: string }; Returns: string }
      development_parent_only_portals: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      development_portal_busy: {
        Args: { _development_id: string; _portal_key: string }
        Returns: boolean
      }
      development_portal_job_advance: {
        Args: { _index: number; _job_id: string; _reason: string }
        Returns: undefined
      }
      development_portal_job_finish: {
        Args: { _error: string; _job_id: string }
        Returns: undefined
      }
      development_portal_job_release: {
        Args: { _job_id: string }
        Returns: undefined
      }
      development_portal_job_step: { Args: { _job_id: string }; Returns: Json }
      development_portal_remaining: {
        Args: { _development_id: string }
        Returns: Json
      }
      development_portal_remaining_units: {
        Args: { _development_id: string; _portal_key: string }
        Returns: string[]
      }
      development_resync: {
        Args: {
          _actor_id: string
          _allowed_portals: string[]
          _eligible_portals: string[]
          _organization_id: string
          _start: boolean
        }
        Returns: Json
      }
      development_route_other_pending: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      development_summaries: { Args: { _ids: string[] }; Returns: Json }
      development_unit_operation_advance: {
        Args: { _index: number; _job_id: string; _reason: string }
        Returns: undefined
      }
      development_unit_operation_finish: {
        Args: { _error: string; _job_id: string }
        Returns: undefined
      }
      development_unit_operation_step: {
        Args: { _job_id: string }
        Returns: Json
      }
      development_unit_summary: { Args: { _id: string }; Returns: Json }
      development_worker_pending: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      duplicate_property_exact: {
        Args: {
          _documents: Json
          _images: Json
          _owner_report_settings: Json
          _portal_texts: Json
          _property: Json
          _source_id: string
        }
        Returns: Json
      }
      email_job_finish: {
        Args: { _error?: string; _job_id: string; _ok: boolean }
        Returns: undefined
      }
      email_jobs_claim: {
        Args: { _kind: string; _limit?: number }
        Returns: {
          attempts: number
          id: string
          max_attempts: number
          message_id: string
          payload: Json
        }[]
      }
      email_thread_refresh: { Args: { _thread_id: string }; Returns: undefined }
      email_thread_resolve: {
        Args: {
          _counterpart: string
          _mailbox_id: string
          _max_age_days?: number
          _participants: string[]
          _subject: string
          _subject_key: string
        }
        Returns: string
      }
      email_thread_upsert: {
        Args: {
          _mailbox_id: string
          _participants: string[]
          _subject: string
          _subject_key: string
        }
        Returns: string
      }
      email_threads_purge: {
        Args: { _actor: string; _thread_ids: string[] }
        Returns: Json
      }
      email_threads_restore: {
        Args: { _thread_ids: string[] }
        Returns: number
      }
      email_threads_trash: { Args: { _thread_ids: string[] }; Returns: number }
      enqueue_mva_initial_pending: {
        Args: { _id: string; _token: string }
        Returns: number
      }
      enqueue_portal_contact_update: {
        Args: {
          _actor: string
          _next: string
          _org: string
          _portal: string
          _property: string
          _superadmin: boolean
        }
        Returns: undefined
      }
      ensure_superadmin_profile: { Args: { _user: string }; Returns: undefined }
      extension_create_property: {
        Args: {
          _hash: string
          _key: string
          _org: string
          _owner: Json
          _p: Json
          _source: Json
          _user: string
        }
        Returns: Json
      }
      extension_rate_take: {
        Args: { _limit?: number; _token_id: string }
        Returns: Json
      }
      finish_collaborator_offer_delivery: {
        Args: { _id: string }
        Returns: string
      }
      finish_mva_initial_sync: {
        Args: { _error?: string; _id: string; _token: string }
        Returns: boolean
      }
      finish_mva_lead_delivery: {
        Args: { _claim: string; _delivered: boolean; _org: string }
        Returns: boolean
      }
      finish_offer_client_delivery: { Args: { _id: string }; Returns: string }
      finish_onboarding_guide: {
        Args: { p_completed: boolean; p_guide_id: string }
        Returns: undefined
      }
      finish_portal_publish_job: {
        Args: {
          _action: string
          _id: string
          _message: string
          _ok: boolean
          _retry_ms: number
          _status: string
          _token: string
        }
        Returns: boolean
      }
      handoff_lead: {
        Args: { p_lead_id: string; p_to_user: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      home_actions_visible: {
        Args: { _ids: string[]; _org: string; _scope: string }
        Returns: string[]
      }
      home_active_properties: {
        Args: { _agent?: string; _org: string }
        Returns: Json
      }
      home_brief_properties: {
        Args: { _agent?: string; _org: string }
        Returns: Json
      }
      home_brief_properties_without_photos: {
        Args: { _agent?: string; _org: string }
        Returns: Json
      }
      home_brief_publications: { Args: { _org: string }; Returns: Json }
      home_calculator_config_valid: { Args: { c: Json }; Returns: boolean }
      home_lead_event_summary: { Args: { _org: string }; Returns: Json }
      home_new_owner_listings: {
        Args: { _limit?: number; _now?: string; _places: Json }
        Returns: Json
      }
      home_price_acp: { Args: { _ids: string[]; _org: string }; Returns: Json }
      home_price_pool: {
        Args: { _city: string; _max_surface: number; _min_surface: number }
        Returns: Json
      }
      home_properties_with_recent_leads: {
        Args: { _org: string; _since: string }
        Returns: Json
      }
      home_publication_summary: { Args: { _org: string }; Returns: Json }
      housera_lead_status_for_stage: {
        Args: { _stage: string }
        Returns: string
      }
      iban_ro_valid: { Args: { _iban: string }; Returns: boolean }
      impersonation_expire_stale: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      impersonation_preview_by_token: {
        Args: { _hash: string; _id: string }
        Returns: Json
      }
      impersonation_request_create: {
        Args: { _reason: string; _target: string }
        Returns: string
      }
      impersonation_respond: {
        Args: { _accept: boolean; _id: string }
        Returns: undefined
      }
      impersonation_respond_by_token: {
        Args: { _accept: boolean; _hash: string; _id: string }
        Returns: Json
      }
      impersonation_revoke: { Args: { _id: string }; Returns: undefined }
      impersonation_revoke_by_token: {
        Args: { _hash: string; _id: string }
        Returns: Json
      }
      impersonation_set_approve_token: {
        Args: { _hash: string; _id: string }
        Returns: undefined
      }
      impersonation_target: { Args: { _id: string }; Returns: string }
      import_collaboration_offer: {
        Args: { _property_id: string }
        Returns: Json
      }
      import_private_listing: {
        Args: {
          _consent: boolean
          _images: Json
          _listing_id: string
          _property_id: string
        }
        Returns: Json
      }
      is_chat_participant: {
        Args: { _conv: string; _user: string }
        Returns: boolean
      }
      is_commission_admin: { Args: { _org: string }; Returns: boolean }
      is_org_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_superadmin: { Args: Record<PropertyKey, never>; Returns: boolean }
      lacheie_image_limit_recovery_due: {
        Args: { _every_seconds?: number }
        Returns: boolean
      }
      lacheie_resend_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      lacheie_resend_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      lead_ai_claim: {
        Args: { _limit?: number }
        Returns: {
          attempts: number
          changes_applied_at: string | null
          created_at: string
          draft: string | null
          draft_language: string | null
          draft_meta: Json | null
          extracted: Json | null
          id: string
          intent: string | null
          lead_id: string
          locked_until: string | null
          message_id: string | null
          organization_id: string
          proposed_changes: NonNullable<Json>
          request_created: boolean
          request_id: string | null
          score: number | null
          score_reason: string | null
          skip_reason: string | null
          source_kind: string
          source_text: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "lead_ai_insights"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      listing_fold_name: { Args: { v: string }; Returns: string }
      listing_image_replace: {
        Args: { _job_id: string; _stored_url: string }
        Returns: boolean
      }
      listing_place_label: { Args: { v: string }; Returns: string }
      listing_sector_label: { Args: { v: string }; Returns: string }
      mail_rate_limit_hit: {
        Args: { _bucket: string; _limit: number; _window_seconds: number }
        Returns: boolean
      }
      mail_thread_list: {
        Args: {
          _has_attachments?: boolean
          _limit: number
          _mailbox_id: string
          _offset: number
          _status: string
          _unread_only?: boolean
        }
        Returns: {
          has_attachments: boolean
          id: string
          last_direction: string
          last_has_html: boolean
          last_message_at: string
          last_stripped_text: string
          last_text_body: string
          mailbox_id: string
          message_count: number
          participants: string[]
          status: string
          subject: string
          unread_count: number
        }[]
      }
      mail_thread_search: {
        Args: {
          _from?: string
          _has_attachments?: boolean
          _limit: number
          _mailbox_id: string
          _offset: number
          _q?: string
          _status: string
          _to?: string
          _unread_only?: boolean
        }
        Returns: {
          has_attachments: boolean
          id: string
          last_direction: string
          last_has_html: boolean
          last_message_at: string
          last_stripped_text: string
          last_text_body: string
          mailbox_id: string
          message_count: number
          participants: string[]
          status: string
          subject: string
          unread_count: number
        }[]
      }
      mail_thread_search_count: {
        Args: {
          _from?: string
          _has_attachments?: boolean
          _mailbox_id: string
          _q?: string
          _status: string
          _to?: string
          _unread_only?: boolean
        }
        Returns: number
      }
      mail_webhook_nonce_claim: {
        Args: { _bucket: string; _token: string; _ttl_seconds: number }
        Returns: boolean
      }
      market_listings_lifecycle: { Args: { _now?: string }; Returns: Json }
      market_sync_claim: {
        Args: { _source: string; _stale_seconds?: number }
        Returns: boolean
      }
      market_sync_release: {
        Args: {
          _error?: string
          _ok: boolean
          _run_id?: string
          _source: string
        }
        Returns: undefined
      }
      mobile_handoff_deposit: {
        Args: {
          p_challenge: string
          p_cipher: string
          p_link_hash: string
          p_short_hash: string
          p_ttl_seconds?: number
          p_user_id: string
        }
        Returns: string
      }
      mobile_handoff_redeem: {
        Args: { p_challenge: string; p_code_hash: string; p_short: boolean }
        Returns: Json
      }
      mobile_handoff_step_allow: {
        Args: { p_attempt: string }
        Returns: boolean
      }
      mobile_handoff_sweep: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      neutral_offer_media: {
        Args: { _code: string; _index: number }
        Returns: string
      }
      neutral_offer_text: {
        Args: { _org: string; _text: string }
        Returns: string
      }
      next_contract_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      next_property_reference: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      normalize_listing_geography: {
        Args: {
          _city: string
          _county: string
          _neighborhood: string
          _zone: string
        }
        Returns: {
          city: string
          county: string
          neighborhood: string
          zone: string
        }[]
      }
      ofera_nomenclature_apply: {
        Args: { p_actor?: string; p_payload: Json }
        Returns: Json
      }
      ofera_token_claim: {
        Args: { p_owner: string; p_rejected_revision?: string }
        Returns: boolean
      }
      offer_slug: {
        Args: {
          _city: string
          _disambiguator?: string
          _district: string
          _reference: string
          _rooms: number
          _type: string
        }
        Returns: string
      }
      offer_slug_part: { Args: { _t: string }; Returns: string }
      olx_direct_refresh_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      olx_direct_refresh_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      olx_direct_status_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      olx_direct_status_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      org_access_block_info: { Args: Record<PropertyKey, never>; Returns: Json }
      org_access_blocked: { Args: Record<PropertyKey, never>; Returns: string }
      org_active_accounts: { Args: { _org: string }; Returns: number }
      org_is_review_demo: { Args: { _org: string }; Returns: boolean }
      org_public_slug_for: {
        Args: { _city: string; _id: string; _name: string }
        Returns: string
      }
      org_seat_usage: {
        Args: { _org: string }
        Returns: {
          plan: string
          seat_limit: number
          used: number
        }[]
      }
      outreach_campaign_control: {
        Args: { _action: string; _campaign_id: string; _settings?: Json }
        Returns: string
      }
      outreach_campaign_progress: {
        Args: { _campaign_id: string }
        Returns: Json
      }
      outreach_exclude: { Args: { _recipient_id: string }; Returns: undefined }
      outreach_import: {
        Args: {
          _duplicates?: number
          _invalid?: number
          _list_id?: string
          _name: string
          _rows: Json
        }
        Returns: Json
      }
      outreach_in_window: {
        Args: {
          _at: string
          c: Omit<
            Database["public"]["Tables"]["outreach_campaigns"]["Row"],
            Database["public"]["Tables"]["outreach_campaigns"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      outreach_list_detail: {
        Args: {
          _city?: string
          _list_id: string
          _page?: number
          _q?: string
          _status?: string
        }
        Returns: Json
      }
      outreach_list_summaries: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      outreach_new_token: { Args: Record<PropertyKey, never>; Returns: string }
      outreach_recipient_action: {
        Args: { _action: string; _recipient_id: string }
        Returns: undefined
      }
      outreach_send_claim: { Args: { _campaign_id: string }; Returns: Json }
      outreach_send_due: { Args: Record<PropertyKey, never>; Returns: string[] }
      outreach_send_recheck: {
        Args: { _recipient_id: string }
        Returns: boolean
      }
      outreach_send_result: {
        Args: {
          _campaign_id: string
          _error: string
          _fatal: boolean
          _ok: boolean
          _recipient_id: string
        }
        Returns: string
      }
      outreach_test_send_take: {
        Args: { _campaign_id: string; _to: string }
        Returns: boolean
      }
      outreach_unsubscribe: {
        Args: { _channel?: string; _ip: string; _token: string }
        Returns: string
      }
      outreach_unsubscribe_preview: {
        Args: { _ip: string; _token: string }
        Returns: Json
      }
      outreach_unsubscribe_rate: { Args: { _ip: string }; Returns: boolean }
      owner_can_auto_send: { Args: { _contact: string }; Returns: boolean }
      owner_listings_facets: { Args: { _scope?: string }; Returns: Json }
      owner_listings_page: {
        Args: {
          _filters?: Json
          _limit?: number
          _offset?: number
          _sort?: string
          _today?: string
        }
        Returns: Json
      }
      owner_listings_place_clause: { Args: { _choices: Json }; Returns: string }
      owner_listings_place_tree: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      partner_api_apply_sync: {
        Args: {
          _agencies: Json
          _agents: Json
          _developments?: Json
          _listings: Json
          _portal: string
        }
        Returns: undefined
      }
      partner_api_backfill_listing_extras: {
        Args: { _org: string; _portal: string; _rows: Json }
        Returns: number
      }
      partner_api_cleanup: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      partner_api_cleanup_before_webhooks: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      partner_api_email_claim: {
        Args: { _environment: string; _lead: string; _portal: string }
        Returns: boolean
      }
      partner_api_enqueue_sync: {
        Args: { _orgs: string[] }
        Returns: undefined
      }
      partner_api_idempotency_claim: {
        Args: {
          _environment: string
          _hash: string
          _key: string
          _owner: string
          _portal: string
        }
        Returns: Json
      }
      partner_api_lead_claim: {
        Args: {
          _environment: string
          _external: string
          _org: string
          _owner: string
          _portal: string
        }
        Returns: Json
      }
      partner_api_lead_finish: {
        Args: {
          _environment: string
          _external: string
          _lead: string
          _owner: string
          _portal: string
        }
        Returns: undefined
      }
      partner_api_listing_allowed: {
        Args: {
          _environment: string
          _id: string
          _portal: string
          _recent: boolean
        }
        Returns: string
      }
      partner_api_message_apply: {
        Args: {
          _body: string
          _created: string
          _environment: string
          _external: string
          _lead: string
          _portal: string
        }
        Returns: Json
      }
      partner_api_publication_apply: {
        Args: {
          _body: Json
          _environment: string
          _id: string
          _portal: string
        }
        Returns: Json
      }
      partner_api_purge: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      partner_api_rate_take: { Args: { _key_id: string }; Returns: Json }
      partner_api_sandbox_reset: { Args: { _portal: string }; Returns: Json }
      partner_api_sandbox_simulate: {
        Args: { _action: string; _portal: string }
        Returns: Json
      }
      partner_api_sandbox_write: {
        Args: {
          _external: string
          _kind: string
          _payload: Json
          _portal: string
        }
        Returns: Json
      }
      partner_api_stats_apply: {
        Args: { _environment: string; _items: Json; _portal: string }
        Returns: Json
      }
      partner_api_sync_lease_acquire: {
        Args: { _holder: string; _seconds: number }
        Returns: boolean
      }
      partner_api_sync_lease_release: {
        Args: { _holder: string }
        Returns: undefined
      }
      partner_api_sync_lease_renew: {
        Args: { _holder: string; _seconds: number }
        Returns: boolean
      }
      partner_api_sync_queue_begin: {
        Args: { _holder: string; _org: string; _seconds: number }
        Returns: boolean
      }
      partner_api_sync_queue_due: {
        Args: { _every_seconds: number; _skip?: string[] }
        Returns: number
      }
      partner_api_sync_queue_fail: {
        Args: { _org: string }
        Returns: undefined
      }
      partner_api_sync_queue_finish: {
        Args: { _org: string; _portals: string[]; _record?: boolean }
        Returns: string
      }
      partner_api_sync_queue_mark: {
        Args: { _org: string; _portal: string }
        Returns: undefined
      }
      partner_api_sync_queue_peek: {
        Args: { _limit: number }
        Returns: {
          done: string[]
          organization_id: string
          recent_error: boolean
          size: number
          waiting_seconds: number
        }[]
      }
      partner_api_sync_stale_alert: {
        Args: { _minutes?: number }
        Returns: number
      }
      partner_api_sync_withdrawal_hold: {
        Args: {
          _gap_minutes?: number
          _minutes?: number
          _org: string
          _portal: string
          _withdrawals: number
        }
        Returns: boolean
      }
      partner_api_take_sync_queue: {
        Args: { _limit: number }
        Returns: string[]
      }
      partner_api_write_allowed: {
        Args: { _environment: string; _org: string; _portal: string }
        Returns: boolean
      }
      partner_portal_deletion_counts: { Args: { _slug: string }; Returns: Json }
      partner_portal_deletion_summary: {
        Args: { _slug: string }
        Returns: Json
      }
      partner_portal_is_builtin: { Args: { _slug: string }; Returns: boolean }
      partner_webhook_claim: {
        Args: { _environment?: string; _owner: string; _portal?: string }
        Returns: Json
      }
      partner_webhook_claim_batch: {
        Args: {
          _environment?: string
          _limit?: number
          _owner: string
          _portal?: string
        }
        Returns: Json
      }
      partner_webhook_finish: {
        Args: {
          _delivery: string
          _duration: number
          _error: string
          _http: number
          _id: string
          _ok: boolean
          _owner: string
        }
        Returns: boolean
      }
      partner_webhook_incident_cleanup: {
        Args: {
          _apply?: boolean
          _portals: string[]
          _u_from: string
          _u_to: string
          _w_from: string
          _w_to: string
        }
        Returns: Json
      }
      partner_webhook_put: {
        Args: {
          _environment: string
          _events: string[]
          _portal: string
          _secret?: string
          _url: string
        }
        Returns: Json
      }
      partner_webhook_test_enqueue: {
        Args: { _environment: string; _portal: string }
        Returns: string
      }
      partner_webhook_wake: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      plan_agent_limit: { Args: { _plan: string }; Returns: number }
      plan_label: { Args: { _plan: string }; Returns: string }
      plan_seat_limit_message: { Args: { _plan: string }; Returns: string }
      plan_seat_refusal: {
        Args: { _plan: string; _used: number }
        Returns: string
      }
      plan_seats_used: {
        Args: { _org: string; _plan: string }
        Returns: number
      }
      plan_solo_switch_refusal: { Args: { _accounts: number }; Returns: string }
      plan_switch_refusal: {
        Args: { _accounts: number; _plan: string }
        Returns: string
      }
      platform_actor: { Args: { _actor: string }; Returns: boolean }
      platform_role_active: {
        Args: { _session: string; _user: string }
        Returns: boolean
      }
      portal_alert_class: {
        Args: { _code?: string; _http?: number; _message: string }
        Returns: string
      }
      portal_alert_display_name: {
        Args: { _name?: string; _portal: string }
        Returns: string
      }
      portal_alert_safe_text: { Args: { _text: string }; Returns: string }
      portal_bulk_activity: {
        Args: { _org: string; _since: string; _user: string }
        Returns: Json
      }
      portal_bulk_arm: { Args: Record<PropertyKey, never>; Returns: undefined }
      portal_bulk_claim_agencies: {
        Args: {
          _limit: number
          _max_active: number
          _only?: string
          _ttl_seconds: number
          _worker: string
        }
        Returns: {
          organization_id: string
          pending: number
        }[]
      }
      portal_bulk_lease_release: {
        Args: { _org: string; _worker: string }
        Returns: undefined
      }
      portal_bulk_lease_renew: {
        Args: { _org: string; _ttl_seconds: number; _worker: string }
        Returns: boolean
      }
      portal_bulk_next_agency: {
        Args: { _limit: number; _org: string }
        Returns: {
          job_id: string
          organization_id: string
          property_id: string
          requested_by: string
        }[]
      }
      portal_bulk_refresh_job: {
        Args: { _job: string; _started?: boolean }
        Returns: undefined
      }
      portal_bulk_tick: { Args: Record<PropertyKey, never>; Returns: undefined }
      portal_bulk_withdraw_feed: {
        Args: { _limit?: number; _org: string; _portals: Json }
        Returns: Json
      }
      portal_index_key_touch: { Args: { _id: string }; Returns: undefined }
      portal_publish_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      portal_publish_kick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      portal_publish_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      portal_slot_withdraw_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      portal_slot_withdraw_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      portal_status_withdraw_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      portal_status_withdraw_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      profile_public_slug_for: {
        Args: { _id: string; _name: string; _org: string }
        Returns: string
      }
      promotion_usage_add: {
        Args: {
          _delta: number
          _organization_id: string
          _portal_key: string
          _service_key: string
          _user_id: string
        }
        Returns: number
      }
      promotion_withdraw_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      promotion_withdraw_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      property_copy_actor_can_write: {
        Args: { _actor: string; _original: string; _texts: boolean }
        Returns: boolean
      }
      property_copy_blank_false_columns: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      property_copy_image_removals_claim: {
        Args: { _limit?: number }
        Returns: string[]
      }
      property_copy_image_removals_finish: {
        Args: { _ok: boolean; _paths: string[] }
        Returns: undefined
      }
      property_copy_images_apply: {
        Args: {
          _copied?: string[]
          _copy_id: string
          _partial?: boolean
          _version: number
        }
        Returns: Json
      }
      property_copy_images_claim: {
        Args: { _lease_seconds?: number; _limit?: number }
        Returns: {
          attempts: number
          copy_id: string
          last_attempt_at: string | null
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          organization_id: string | null
          original_id: string
          requested_at: string
          requested_by: string | null
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "property_copy_image_sync_queue"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      property_copy_images_desired: {
        Args: { _copy_id: string }
        Returns: {
          alt: string
          height: number
          include_in_publish: boolean
          is_confidential: boolean
          is_floor_plan: boolean
          pos: number
          source_id: string
          source_path: string
          source_url: string
          target_path: string
          target_url: string
          width: number
        }[]
      }
      property_copy_images_fail: {
        Args: { _copy_id: string; _error: string }
        Returns: undefined
      }
      property_copy_images_plan: { Args: { _copy_id: string }; Returns: Json }
      property_copy_is_blank: {
        Args: { _blank_false: boolean; _v: Json }
        Returns: boolean
      }
      property_copy_norm: { Args: { _v: Json }; Returns: Json }
      property_copy_resync_plan: {
        Args: { _actor: string; _original: string }
        Returns: Json
      }
      property_copy_resync_preview: {
        Args: { _actor: string; _copy_id: string }
        Returns: Json
      }
      property_copy_state_apply: { Args: { _copy_id: string }; Returns: string }
      property_copy_state_withdraw: {
        Args: { _actor: string; _copy: string; _org: string; _reason: string }
        Returns: undefined
      }
      property_copy_sync_apply: { Args: { _copy_id: string }; Returns: string }
      property_copy_sync_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      property_copy_sync_excluded: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      property_copy_sync_tick: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      property_copy_texts_apply: { Args: { _copy_id: string }; Returns: string }
      property_copy_texts_kept: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      property_copy_texts_resync_plan: {
        Args: { _actor: string; _original: string }
        Returns: Json
      }
      property_copy_texts_resync_preview: {
        Args: { _actor: string; _copy_id: string }
        Returns: Json
      }
      property_copy_texts_write_original: {
        Args: {
          _actor: string
          _from: string
          _original: string
          _portal: string
          _source: string
        }
        Returns: undefined
      }
      property_copy_write_original: {
        Args: {
          _actor: string
          _copy: string
          _original: string
          _source: string
          _values: Json
        }
        Returns: undefined
      }
      property_copy_write_values: {
        Args: { _actor: string; _property: string; _values: Json }
        Returns: undefined
      }
      property_images_sync_primary: {
        Args: { _property_id: string }
        Returns: undefined
      }
      property_import_images_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      property_import_images_close_dead: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      property_import_images_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      property_restore_apply: {
        Args: { _actor: string; _id: string; _sync?: Json }
        Returns: string
      }
      property_soft_delete_apply: {
        Args: { _actor: string; _id: string; _sync?: Json }
        Returns: string
      }
      prospect_import_to_crm: {
        Args: {
          _actor: string
          _link_contact?: string
          _org: string
          _phone?: string
          _prospect: string
        }
        Returns: Json
      }
      public_agency_agent_list: {
        Args: { _slug: string }
        Returns: {
          full_name: string
          has_avatar: boolean
          job_title: string
          offer_count: number
          slug: string
        }[]
      }
      public_agency_agents: {
        Args: { _org: string }
        Returns: {
          bio: string
          full_name: string
          job_title: string
          phone: string
        }[]
      }
      public_agency_city: { Args: { _slug: string }; Returns: string }
      public_agency_description_stats: {
        Args: { _slug: string }
        Returns: Json
      }
      public_agency_offers: {
        Args: {
          _agency_slug: string
          _agent_slug?: string
          _limit?: number
          _offset?: number
        }
        Returns: {
          city: string
          currency: string
          district: string
          image_id: string
          price: number
          property_type: string
          rooms: number
          slug: string
          surface: number
          title: string
          total: number
          transaction_kind: string
          updated_at: string
        }[]
      }
      public_agency_page: {
        Args: { _slug: string }
        Returns: {
          city: string
          current_access: boolean
          description: string
          email: string
          has_logo: boolean
          id: string
          name: string
          offer_count: number
          phone: string
          slug: string
          website: string
        }[]
      }
      public_agency_profile: {
        Args: { _slug: string }
        Returns: {
          description: string
          has_logo: boolean
          id: string
          name: string
          slug: string
        }[]
      }
      public_agency_sitemap: {
        Args: Record<PropertyKey, never>
        Returns: {
          lastmod: string
          path: string
        }[]
      }
      public_agent_avatar_path: {
        Args: { _agency_slug: string; _agent_slug: string }
        Returns: string
      }
      public_agent_page: {
        Args: { _agency_slug: string; _agent_slug: string }
        Returns: {
          bio: string
          full_name: string
          has_avatar: boolean
          is_active: boolean
          job_title: string
          offer_count: number
          phone: string
          slug: string
        }[]
      }
      public_llms_statistics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      public_neutral_offer: { Args: { _code: string }; Returns: Json }
      public_offer_agent: {
        Args: { _property_id: string }
        Returns: {
          agency_slug: string
          agent_slug: string
          full_name: string
          has_avatar: boolean
          phone: string
        }[]
      }
      public_offer_listable: { Args: { _id: string }; Returns: boolean }
      public_offer_sitemap: {
        Args: { _limit?: number; _offset?: number }
        Returns: {
          lastmod: string
          slug: string
        }[]
      }
      public_offer_sitemap_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      public_partner_agencies: {
        Args: Record<PropertyKey, never>
        Returns: {
          has_logo: boolean
          id: string
          name: string
          public_slug: string
        }[]
      }
      public_partner_current_access: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["organizations"]["Row"],
            Database["public"]["Tables"]["organizations"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      public_partner_eligible: {
        Args: {
          o: Omit<
            Database["public"]["Tables"]["organizations"]["Row"],
            Database["public"]["Tables"]["organizations"]["ComputedFields"]
          >
        }
        Returns: boolean
      }
      public_partner_logo_path: { Args: { _id: string }; Returns: string }
      public_partner_portal_feedback: {
        Args: Record<PropertyKey, never>
        Returns: {
          reports_link: boolean
          reports_status: boolean
          slug: string
        }[]
      }
      purge_expired_portal_messages: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      purge_old_listings: { Args: Record<PropertyKey, never>; Returns: number }
      qa_purge_demo_organization: { Args: { _org: string }; Returns: string[] }
      qa_reset_demo_organization: { Args: { _org: string }; Returns: Json }
      queue_storia_development: {
        Args: {
          _actor?: string
          _id: string
          _operation: string
          _unit?: string
        }
        Returns: undefined
      }
      rate_limit_hit: {
        Args: { _bucket: string; _limit: number; _window_seconds: number }
        Returns: boolean
      }
      reconcile_portal_alerts: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      reconcile_portal_alerts_batch: {
        Args: { _limit?: number }
        Returns: Record<string, unknown>
      }
      reconcile_portal_alerts_note: {
        Args: { _finished: boolean; _rows: number; _started: string }
        Returns: undefined
      }
      record_portal_alert: {
        Args: {
          _code?: string
          _http?: number
          _message?: string
          _name?: string
          _operation: string
          _org: string
          _portal: string
          _property: string
          _success: boolean
        }
        Returns: undefined
      }
      record_portal_relay_response: {
        Args: { _ok: boolean }
        Returns: undefined
      }
      refresh_public_llms_statistics: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      registration_company_check: {
        Args: { _cui: string; _user_id: string }
        Returns: {
          company_status: string
          cui_digits: string
          inactive_since: string
          legal_name: string
          message: string
          ok: boolean
          trade_registry_number: string
          verified_at: string
        }[]
      }
      reject_registration_request: {
        Args: { _reason?: string; _request_id: string }
        Returns: undefined
      }
      release_collector_source: { Args: { _key: string }; Returns: undefined }
      release_lacheie_resend_job: {
        Args: { _job_id: string }
        Returns: undefined
      }
      release_portal_operation_lock: {
        Args: {
          _lock_key: string
          _organization_id: string
          _owner_token: string
          _portal: string
        }
        Returns: undefined
      }
      release_portal_slot_withdraw_job: {
        Args: { _job_id: string }
        Returns: undefined
      }
      release_promotion_withdraw_job: {
        Args: { _job_id: string }
        Returns: undefined
      }
      reorder_development_images: {
        Args: { _id: string; _images: string[] }
        Returns: undefined
      }
      request_contract_deletion: {
        Args: { _contract_id: string; _reason: string }
        Returns: string
      }
      request_mva_withdrawal: {
        Args: { _actor?: string; _org: string; _property: string }
        Returns: string
      }
      request_storia_development: {
        Args: { _confirmed?: string[]; _id: string; _withdraw?: boolean }
        Returns: undefined
      }
      requeue_lacheie_image_limit_jobs: {
        Args: { _defer?: boolean }
        Returns: number
      }
      reservation_access_get: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      reservation_access_set: {
        Args: { _agents?: string[]; _mode: string }
        Returns: Json
      }
      reservation_can_create: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      reserve_video_narration: {
        Args: {
          p_duration: number
          p_key: string
          p_model: string
          p_org: string
          p_property: string
          p_text: string
          p_user: string
          p_voice: string
        }
        Returns: string
      }
      resolve_subscription_request: {
        Args: {
          _expires?: string
          _reason?: string
          _request: string
          _starts?: string
          _status: string
        }
        Returns: undefined
      }
      restore_contract: { Args: { _contract_id: string }; Returns: undefined }
      restore_lead: { Args: { _id: string }; Returns: string }
      restore_property: { Args: { _id: string }; Returns: string }
      resume_development_portal_units: {
        Args: {
          _actor_id: string
          _development_id: string
          _eligible_portals: string[]
          _portal_key: string
        }
        Returns: Json
      }
      review_demo_collab_reset: {
        Args: { _actor?: string; _agent: string; _org: string }
        Returns: Json
      }
      review_demo_id: { Args: { _key: string; _org: string }; Returns: string }
      review_demo_message: { Args: { _kind: string }; Returns: string }
      review_demo_rental_body: {
        Args: {
          _landlord: string
          _property: string
          _rent: string
          _rooms: string
          _signed: string
          _start: string
          _tenant: string
        }
        Returns: string
      }
      review_demo_reset: {
        Args: { _actor?: string; _agent: string; _org: string }
        Returns: Json
      }
      review_demo_reset_all: {
        Args: { _actor?: string; _agent: string; _org: string }
        Returns: Json
      }
      review_demo_ring_allows: {
        Args: { _a: string; _b: string }
        Returns: boolean
      }
      ro_normalize_name: { Args: { _v: string }; Returns: string }
      ro_phone_key: { Args: { _raw: string }; Returns: string }
      save_contract_number_series: {
        Args: { _kind: string; _next_number: number; _series: string }
        Returns: undefined
      }
      save_immoflux_connection: {
        Args: {
          _actor: string
          _digest: string
          _enabled: boolean
          _encrypted: string
          _host: string
          _organization_id: string
          _slug: string
        }
        Returns: undefined
      }
      save_property_portal_texts: {
        Args: { _property: string; _texts: Json }
        Returns: string[]
      }
      schedule_imo24_image_retry: {
        Args: {
          _actor: string
          _delay_seconds: number
          _max: number
          _org: string
          _property: string
        }
        Returns: number
      }
      search_listings_places: {
        Args: { _choices: Json }
        Returns: {
          availability: string | null
          bca: string | null
          building_type: string | null
          city: string | null
          city_key: string | null
          county: string | null
          county_key: string | null
          currency: string | null
          description: string | null
          external_id: string
          fingerprint: string | null
          first_seen_at: string
          floor: string | null
          floor_num: number | null
          floors_count: number | null
          furnished: string | null
          has_lift: string | null
          heating: string | null
          id: string
          images: string[] | null
          is_owner: boolean | null
          location: string | null
          min_term: string | null
          neighborhood: string | null
          neighborhood_key: string | null
          owner_type: string | null
          parking: string | null
          phone: string | null
          plot_area: number | null
          price: number | null
          price_per_m2: number | null
          property_type: string | null
          published_at: string | null
          raw_data: Json | null
          rooms: number | null
          scraped_at: string | null
          source: string
          source_city: string | null
          source_county: string | null
          source_neighborhood: string | null
          source_zone: string | null
          surface: number | null
          title: string | null
          transaction_type: string | null
          updated_at: string
          url: string | null
          year_built: number | null
          zone: string | null
          zone_key: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "listings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      search_place_city_key: { Args: { v: string }; Returns: string }
      search_place_matches: {
        Args: {
          _choices: Json
          _city: string
          _county: string
          _neighborhood: string
          _zone: string
        }
        Returns: boolean
      }
      search_properties_places: {
        Args: { _choices: Json }
        Returns: {
          additional_spaces: string[]
          address: string | null
          address_apartment: string | null
          address_building: string | null
          address_staircase: string | null
          appliances: string[]
          archived_at: string | null
          archived_by: string | null
          assigned_to: string | null
          balconies: number | null
          balcony: boolean
          balcony_surface: number | null
          bathroom_window: boolean
          bathrooms: number | null
          bedrooms: number | null
          blinds: string[]
          build_year: number | null
          building_amenities: string[]
          building_floors: number | null
          building_structure: string | null
          building_type: string | null
          built_surface: number | null
          category: string | null
          city: string | null
          cloned_from_property_id: string | null
          collab_commission_percent: number | null
          collab_terms: string | null
          collaboration: boolean
          collaboration_imported: boolean
          collaboration_opted_out: boolean
          comfort: string | null
          commercial_location: string | null
          commission: string | null
          construction_stage: string | null
          cooling_systems: string[]
          county: string | null
          county_siruta_code: number | null
          created_at: string
          created_by: string | null
          currency: string
          deleted_at: string | null
          deleted_by: string | null
          description: string | null
          destination: string | null
          development_id: string | null
          development_withdrawn_at: string | null
          district: string | null
          energy_class: string | null
          entry_door: string[]
          external_id: string | null
          external_reference: string | null
          features: string[]
          finish_state: string | null
          flood_risk: boolean | null
          floor: number | null
          floor_finishes: string[]
          floor_label: string | null
          for_rent: boolean
          for_sale: boolean
          furnishing: string | null
          garages: number | null
          garden_surface: number | null
          has_attic: boolean
          has_basement: boolean
          has_ground_floor: boolean
          has_loft: boolean
          has_semi_basement: boolean
          heating: string | null
          heating_systems: string[]
          id: string
          insulation: string[]
          interior_doors: string[]
          internal_notes: string | null
          is_exclusive: boolean | null
          key_in_agency: boolean
          kitchen_features: string[]
          kitchens: number | null
          land_classification: string | null
          land_surface: number | null
          last_activity_at: string | null
          lat: number | null
          layout: string | null
          lng: number | null
          locality_siruta_code: number | null
          location_precise: boolean
          market: string | null
          metering: string[]
          misc_features: string[]
          negotiable: boolean
          open_kitchen: boolean
          organization_id: string
          orientation: string | null
          owner_contact_id: string | null
          parking: string | null
          parking_spaces: number | null
          pet_friendly: boolean
          postal_code: string | null
          postal_code_resolved_at: string | null
          postal_code_resolved_from: string | null
          postal_code_source: string | null
          pre_archive_status:
            | Database["public"]["Enums"]["property_status"]
            | null
          pre_delete_status:
            | Database["public"]["Enums"]["property_status"]
            | null
          price: number | null
          price_plus_vat: boolean
          property_type: string
          public_slug: string | null
          publish_status: string
          published_at: string | null
          recessed_floors: number | null
          reference: string | null
          renovation_year: number | null
          rent_currency: string | null
          rent_price: number | null
          rooms: number | null
          sale_currency: string | null
          sale_price: number | null
          seismic_risk: string | null
          shutters: string[]
          source: string | null
          status: Database["public"]["Enums"]["property_status"]
          storia_auto_renew: boolean | null
          street: string | null
          street_arrangement: string[]
          street_frontage: number | null
          street_number: string | null
          surface: number | null
          tags: string[]
          terrace_surface: number | null
          terraces: number | null
          title: string
          total_usable_surface: number | null
          transaction_kind: Database["public"]["Enums"]["transaction_kind"]
          uat_siruta_code: number | null
          updated_at: string
          updated_by: string | null
          usable_surface: number | null
          utilities: string[]
          vat_included: boolean
          video_url: string | null
          views: string[]
          virtual_tour_url: string | null
          wall_finishes: string[]
          windows: string[]
        }[]
        SetofOptions: {
          from: "*"
          to: "properties"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      seo_indexnow_claim: { Args: Record<PropertyKey, never>; Returns: boolean }
      seo_indexnow_post: {
        Args: { _body: Json; _endpoint: string }
        Returns: number
      }
      seo_indexnow_response: {
        Args: { _id: number }
        Returns: {
          arrived: boolean
          retry_after: string
          status: number
        }[]
      }
      set_development_portal_selections: {
        Args: {
          _actor_id: string
          _changes: Json
          _development_id: string
          _eligible_portals: string[]
        }
        Returns: Json
      }
      set_organization_bank_account: {
        Args: { _bank_name: string; _iban: string }
        Returns: Json
      }
      set_organization_subscription: {
        Args: { _org: string; _term: string }
        Returns: string
      }
      site_feed_record_visit: {
        Args: {
          _occurred_on: string
          _org: string
          _property: string
          _source: string
          _views: number
        }
        Returns: undefined
      }
      site_feed_record_visit_event: {
        Args: {
          _event_id: string
          _identity: string
          _occurred_on: string
          _org: string
          _property: string
          _source: string
          _views: number
        }
        Returns: boolean
      }
      start_development_clone_job: {
        Args: { _development_id: string; _property_ids: string[] }
        Returns: string
      }
      start_development_unit_operation: {
        Args: {
          _development_id: string
          _operation: string
          _property_ids: string[]
        }
        Returns: string
      }
      start_mva_initial_sync: {
        Args: {
          _actor: string
          _encrypted: string
          _hash: string
          _org: string
        }
        Returns: string
      }
      start_portal_bulk_job: {
        Args: {
          _accepted: Json
          _org: string
          _requested_by: string
          _skipped: Json
        }
        Returns: Json
      }
      start_portal_contact_updates: {
        Args: {
          _actor: string
          _org: string
          _pairs: Json
          _superadmin: boolean
        }
        Returns: number
      }
      start_portal_publish_jobs: {
        Args: {
          _actor: string
          _deselect_now?: boolean
          _jobs: Json
          _org: string
          _property: string
          _superadmin: boolean
          _sync_existing: boolean
        }
        Returns: string[]
      }
      start_portal_publish_jobs_detailed: {
        Args: {
          _actor: string
          _deselect_now?: boolean
          _jobs: Json
          _org: string
          _property: string
          _superadmin: boolean
          _sync_existing: boolean
        }
        Returns: Json
      }
      start_portal_republish_batch: {
        Args: {
          _busy_message: string
          _developments?: string[]
          _kind: string
          _operation: string
          _org: string
          _pairs: Json
          _portal_keys: string[]
          _requested_by: string
          _scope: string
          _skipped_items: Json
          _superadmin: boolean
          _sync_existing: boolean
        }
        Returns: Json
      }
      start_status_withdrawals: {
        Args: {
          _actor: string
          _manual: Json
          _org: string
          _queued: Json
          _reason: string
        }
        Returns: Json
      }
      store_mva_lead_token_hash: {
        Args: { _claim: string; _hash: string; _org: string }
        Returns: boolean
      }
      storia_expired_deselect: {
        Args: { p_notify?: boolean; p_org: string; p_property: string }
        Returns: boolean
      }
      storia_investment_expired_notify: {
        Args: { p_development: string }
        Returns: boolean
      }
      storia_promo_apply_event: {
        Args: {
          _advert_uuid: string
          _code: string
          _event: string
          _event_at: string
          _expires_at: string
          _message: string
          _olx_id: string
          _olx_url: string
          _started_at: string
          _transaction_id: string
          _vas_uuid: string
        }
        Returns: string
      }
      storia_promo_claim: {
        Args: Record<PropertyKey, never>
        Returns: {
          advert_uuid: string
          attempts: number
          counted: boolean
          created_at: string
          duration_days: number | null
          expires_at: string | null
          id: string
          last_event_at: string | null
          lease_until: string | null
          message: string | null
          not_before: string | null
          olx_id: string | null
          olx_url: string | null
          organization_id: string
          promotion_code: string
          property_id: string
          request_id: string | null
          requested_by: string | null
          retries: number
          started_at: string | null
          status: string
          transaction_id: string | null
          unit_id: string
          updated_at: string
          vas_uuid: string | null
          verify: boolean
        }[]
        SetofOptions: {
          from: "*"
          to: "storia_unit_promotions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      storia_promo_finish: { Args: { _request: string }; Returns: undefined }
      storia_promo_gate: {
        Args: {
          _actor: string
          _code: string
          _ids: string[]
          _is_admin: boolean
          _organization_id: string
        }
        Returns: {
          id: string
          ord: number
          reason: string
        }[]
      }
      storia_promo_instant: { Args: { _code: string }; Returns: boolean }
      storia_promo_limit: {
        Args: {
          _actor: string
          _code: string
          _is_admin: boolean
          _label: string
          _n: number
          _organization_id: string
        }
        Returns: Json
      }
      storia_promo_open: {
        Args: { _code: string; _unit: string }
        Returns: boolean
      }
      storia_promo_preview: {
        Args: {
          _actor: string
          _code: string
          _label: string
          _organization_id: string
          _unit_ids: string[]
        }
        Returns: Json
      }
      storia_promo_refund: { Args: { _id: string }; Returns: undefined }
      storia_promo_reset_usage: {
        Args: {
          _actor: string
          _code?: string
          _organization_id: string
          _user_id: string
        }
        Returns: number
      }
      storia_promo_result: {
        Args: {
          _delay_seconds?: number
          _id: string
          _message?: string
          _outcome: string
          _transaction_id?: string
          _vas_uuid?: string
        }
        Returns: string
      }
      storia_promo_start: {
        Args: {
          _actor: string
          _code: string
          _duration: number
          _key: string
          _label: string
          _organization_id: string
          _unit_ids: string[]
        }
        Returns: Json
      }
      storia_promo_stop: {
        Args: { _actor: string; _reason?: string; _request: string }
        Returns: Json
      }
      storia_promo_ts: { Args: { _value: string }; Returns: string }
      storia_record_expiry: {
        Args: {
          p_code?: string
          p_event_at?: string
          p_org: string
          p_property: string
          p_uuid?: string
          p_valid_to?: string
        }
        Returns: boolean
      }
      storia_unit_expired_deselect: {
        Args: { p_unit: string }
        Returns: boolean
      }
      storia_webhook_retry_arm: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      storia_webhook_retry_tick: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      submit_agency_registration_request: {
        Args: {
          _agency_name: string
          _cui: string
          _full_name: string
          _legal_name: string
          _phone?: string
          _requested_plan?: string
          _requested_term?: string
          _trade_registry_number: string
        }
        Returns: string
      }
      submit_subscription_request: {
        Args: {
          _note?: string
          _plan: string
          _replace?: string
          _term: string
        }
        Returns: string
      }
      subscription_cron_tick: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      subscription_enforce_daily: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      subscription_expired_email_claim: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      subscription_expired_notice: {
        Args: { _expires: string; _is_trial: boolean }
        Returns: {
          body: string
          title: string
        }[]
      }
      subscription_request_org: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      subscription_request_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      superadmin_agency_agent_stats: { Args: { _org: string }; Returns: Json }
      superadmin_agency_stats: {
        Args: { _include_demo?: boolean }
        Returns: Json
      }
      superadmin_create_agency: {
        Args: {
          _city: string
          _cui: string
          _email: string
          _full_name: string
          _legal_name: string
          _name: string
          _phone: string
          _plan: string
          _term: string
          _trade_registry_number: string
          _user_id: string
        }
        Returns: string
      }
      superadmin_delete_organization: {
        Args: { _actor?: string; _org: string }
        Returns: Json
      }
      superadmin_delete_user: {
        Args: { _actor?: string; _reassign_to?: string; _user: string }
        Returns: Json
      }
      superadmin_inactive_agencies: {
        Args: { _include_demo?: boolean }
        Returns: Json
      }
      superadmin_platform_totals: {
        Args: { _include_demo?: boolean }
        Returns: Json
      }
      superadmin_reassign_user_data: {
        Args: { _actor?: string; _from: string; _to: string }
        Returns: Json
      }
      superadmin_user_workload: {
        Args: { _actor?: string; _user: string }
        Returns: Json
      }
      team_activate_agent: {
        Args: { _org: string; _user: string }
        Returns: undefined
      }
      team_attach_agent: {
        Args: {
          _email: string
          _full_name: string
          _org: string
          _phone?: string
          _user: string
        }
        Returns: undefined
      }
      team_invite_agent: {
        Args: { _email: string; _full_name: string; _user_id?: string }
        Returns: Json
      }
      team_remove_agent: { Args: { _user_id: string }; Returns: Json }
      team_seat_guard: { Args: { _org: string }; Returns: undefined }
      vdi_leads_arm: { Args: Record<PropertyKey, never>; Returns: undefined }
      vdi_leads_tick: { Args: Record<PropertyKey, never>; Returns: undefined }
      watermark_prepare_enqueue: {
        Args: { _organization_id: string; _property_ids: string[] }
        Returns: number
      }
      whatsapp_apply_status: {
        Args: {
          _at: string
          _errors: Json
          _phone_number_id: string
          _recipient_phone: string
          _status: string
          _wa_message_id: string
        }
        Returns: string
      }
      whatsapp_apply_template_status: {
        Args: {
          _event: string
          _language: string
          _name: string
          _reason: string
          _template_id: string
          _waba_id: string
        }
        Returns: number
      }
      whatsapp_gateway_apply_status: {
        Args: {
          _at: string
          _session_id: string
          _status: string
          _wa_message_id: string
        }
        Returns: string
      }
      whatsapp_gateway_mark_failed: {
        Args: {
          _at: string
          _client_message_id: string
          _errors: Json
          _session_id: string
        }
        Returns: string
      }
      whatsapp_gateway_mark_sent: {
        Args: {
          _at: string
          _client_message_id: string
          _session_id: string
          _wa_message_id: string
        }
        Returns: string
      }
      whatsapp_gateway_queue_text: {
        Args: {
          _body: string
          _client_message_id: string
          _customer_phone: string
          _max_new_per_day: number
          _max_per_hour: number
          _min_interval_seconds: number
          _user: string
        }
        Returns: Json
      }
      whatsapp_gateway_store_message: {
        Args: {
          _body: string
          _customer_name: string
          _customer_phone: string
          _from_me: boolean
          _message_type: string
          _payload: Json
          _session_id: string
          _wa_message_id: string
          _wa_timestamp: string
        }
        Returns: string
      }
      whatsapp_inbox: {
        Args: Record<PropertyKey, never>
        Returns: {
          contact_id: string
          contact_name: string
          last_at: string
          last_body: string
          last_direction: string
          last_status: string
          last_template: string
          last_type: string
          lead_id: string
          lead_name: string
          phone: string
          unread: number
          wa_name: string
        }[]
      }
      whatsapp_mark_read: {
        Args: { _contact?: string; _phones: string[] }
        Returns: number
      }
      whatsapp_match_contact: {
        Args: { _org: string; _phone: string; _user: string }
        Returns: string
      }
      whatsapp_phone_key: { Args: { _raw: string }; Returns: string }
      whatsapp_record_outbound: {
        Args: {
          _body: string
          _customer_phone: string
          _message_type: string
          _payload: Json
          _template_name: string
          _user: string
          _wa_message_id: string
        }
        Returns: string
      }
      whatsapp_store_message: {
        Args: {
          _body: string
          _customer_name: string
          _customer_phone: string
          _direction: string
          _message_type: string
          _payload: Json
          _phone_number_id: string
          _wa_message_id: string
          _wa_timestamp: string
        }
        Returns: string
      }
      whatsapp_unread_conversations: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      withdraw_contract_deletion_request: {
        Args: { _request_id: string }
        Returns: undefined
      }
      workspace_caller_space: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      workspace_dual: { Args: { _user: string }; Returns: boolean }
      workspace_gmail_daily_limit: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      workspace_gmail_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          frees_at: string
          used: number
        }[]
      }
      workspace_session_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      workspace_set: { Args: { _workspace: string }; Returns: Json }
      workspace_state: { Args: Record<PropertyKey, never>; Returns: Json }
      zup_claim_status: {
        Args: { _organization: string; _property: string; _transaction: string }
        Returns: boolean
      }
      zup_nomenclature_apply: {
        Args: {
          _actor: string
          _organization: string
          _raw: Json
          _snapshot: Json
        }
        Returns: Json
      }
      zup_reserve_request: { Args: { _organization: string }; Returns: number }
    }
    Enums: {
      activity_kind:
        | "call"
        | "meeting"
        | "viewing"
        | "task"
        | "email"
        | "followup"
        | "note"
      activity_status: "planned" | "done" | "cancelled"
      app_role: "superadmin" | "agency_admin" | "agent"
      contact_type:
        | "owner"
        | "buyer"
        | "tenant"
        | "investor"
        | "agent"
        | "partner"
        | "developer"
        | "company"
      lead_stage:
        | "new"
        | "contacted"
        | "qualified"
        | "viewing"
        | "offer"
        | "negotiation"
        | "transaction"
        | "won"
        | "lost"
      org_status:
        | "active"
        | "trial"
        | "suspended"
        | "cancelled"
        | "pending_approval"
      outreach_campaign_status:
        | "draft"
        | "ready"
        | "sending"
        | "paused"
        | "completed"
      outreach_status:
        | "pending"
        | "sent"
        | "failed"
        | "bounced"
        | "unsubscribed"
      property_status:
        | "draft"
        | "active"
        | "reserved"
        | "negotiation"
        | "sold"
        | "rented"
        | "expired"
        | "archived"
      request_kind: "buy" | "rent" | "invest"
      transaction_kind: "sale" | "rent"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      activity_kind: [
        "call",
        "meeting",
        "viewing",
        "task",
        "email",
        "followup",
        "note",
      ],
      activity_status: ["planned", "done", "cancelled"],
      app_role: ["superadmin", "agency_admin", "agent"],
      contact_type: [
        "owner",
        "buyer",
        "tenant",
        "investor",
        "agent",
        "partner",
        "developer",
        "company",
      ],
      lead_stage: [
        "new",
        "contacted",
        "qualified",
        "viewing",
        "offer",
        "negotiation",
        "transaction",
        "won",
        "lost",
      ],
      org_status: [
        "active",
        "trial",
        "suspended",
        "cancelled",
        "pending_approval",
      ],
      outreach_campaign_status: [
        "draft",
        "ready",
        "sending",
        "paused",
        "completed",
      ],
      outreach_status: ["pending", "sent", "failed", "bounced", "unsubscribed"],
      property_status: [
        "draft",
        "active",
        "reserved",
        "negotiation",
        "sold",
        "rented",
        "expired",
        "archived",
      ],
      request_kind: ["buy", "rent", "invest"],
      transaction_kind: ["sale", "rent"],
    },
  },
} as const
