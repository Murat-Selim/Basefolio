import { notFound } from "next/navigation";
import { Workspace } from "@/components/workspace";
export default async function Page({params}:{params:Promise<{view?:string[]}>}) {const {view}=await params; const page=view?.[0]??"discover"; if((view?.length??0)>1 || !["discover","build","portfolio","creator","purchases"].includes(page)) notFound(); return <Workspace page={page}/>;}
