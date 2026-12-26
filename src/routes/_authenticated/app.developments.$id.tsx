import {useState} from 'react';
import {createFileRoute} from '@tanstack/react-router';
import {useSuspenseQuery} from '@tanstack/react-query';
import {DevelopmentForm} from '@/components/app/developments/DevelopmentForm';
import {developmentHead,developmentOptions} from '@/lib/developments';
export const Route=createFileRoute('/_authenticated/app/developments/$id')({head:()=>developmentHead('Fișa ansamblului','Date, fotografii și unități ale ansamblului rezidențial.'),loader:({context,params})=>context.queryClient.ensureQueryData(developmentOptions(params.id)),component:DevelopmentDetail});
function DevelopmentDetail(){const {id}=Route.useParams();return <DevelopmentCard key={id} id={id}/>;}
// The form remounts after each data save (key with updated_at); the open tab is kept here so the save does not jump back to the first tab.
function DevelopmentCard({id}:{id:string}){const {data}=useSuspenseQuery(developmentOptions(id));const [tab,setTab]=useState<string>();return <DevelopmentForm key={data.id+data.updated_at} development={data} {...(tab?{tab}:{})} onTabChange={setTab}/>;}
