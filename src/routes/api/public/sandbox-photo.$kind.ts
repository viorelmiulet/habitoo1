import {createFileRoute} from "@tanstack/react-router";
import {sandboxPhotoResponse} from "@/lib/partner-api/sandbox-photos.server";
export const Route=createFileRoute("/api/public/sandbox-photo/$kind")({server:{handlers:{
  GET:({params})=>sandboxPhotoResponse(params.kind),
  HEAD:({params})=>sandboxPhotoResponse(params.kind,"HEAD"),
}}});
