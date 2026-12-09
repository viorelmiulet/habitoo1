-- FP1: Floor Planner (plan 3D din schița cadastrală) în lanțul Studio AI.
ALTER TABLE public.ai_model_settings ADD COLUMN IF NOT EXISTS floor_plan_model text;

ALTER TABLE public.ai_media_generations DROP CONSTRAINT IF EXISTS ai_media_generations_kind_check;
ALTER TABLE public.ai_media_generations ADD CONSTRAINT ai_media_generations_kind_check CHECK (kind IN ('photo_enhance','photo_video','marketing_image','floor_plan_3d'));

ALTER TABLE public.ai_credit_costs DROP CONSTRAINT IF EXISTS ai_credit_costs_action_check;
ALTER TABLE public.ai_credit_costs ADD CONSTRAINT ai_credit_costs_action_check CHECK (action IN ('text_fast','text_standard','marketing_image','photo_enhance','photo_video','ai_video_voice','listing_autofill','lead_message_analysis','match_message','owner_report','development_description_research','floor_plan_3d'));
INSERT INTO public.ai_credit_costs(action, credits) VALUES ('floor_plan_3d',20) ON CONFLICT (action) DO NOTHING;