import {writeFileSync} from 'node:fs'
import {z} from 'zod'
import {commands} from '../packages/contracts/index.ts'
const paths:Record<string,any>={}
function route(path:string,method:string,name:string,schema?:z.ZodType) {
 const parameters:any[]=Array.from(path.matchAll(/\{(\w+)\}/g),m=>({name:m[1],in:'path',required:true,schema:{type:'string'}}))
 if(schema)parameters.push({name:'Idempotency-Key',in:'header',required:true,schema:{type:'string',format:'uuid'}})
 if(['locations','lots','needs','suggestions','activity'].includes(path)&&!schema)parameters.push(...['limit','cursor'].map(name=>({name,in:'query',schema:{type:name==='limit'?'integer':'string'}})))
 const json=(schema:object)=>({'application/json':{schema}})
 ;(paths['/'+path]??={})[method]={operationId:name,parameters,...(path==='public/demo'?{security:[]}:{}),...(schema?{requestBody:{required:true,content:json(z.toJSONSchema(schema))}}:{}),
 responses:{200:{description:schema?'Committed or replayed':'Authorized projection',content:json(schema?{$ref:'#/components/schemas/Result'}:{type:'object'})},default:{description:'Invalid, unauthorized, conflict or retryable service failure',content:json({$ref:'#/components/schemas/Problem'})}}}
}
for(const path of ['session','board','locations','lots','needs','suggestions','missions/{id}','activity','operations/{command}/{key}','public/demo'])route(path,'get','read_'+path.split('/')[0])
for(const [name,schema] of Object.entries(commands))route(({reserve:'missions',amend:'needs/{id}',adjustments:'lots/{id}/adjustments'} as Record<string,string>)[name]??(['locations','lots','needs'].includes(name)?name:'missions/{id}/'+name),name==='amend'?'patch':'post',name,schema)
function fields(...keys:string[]){return {type:'object',properties:Object.fromEntries(keys.map(k=>[k,{type:'string'}])),required:keys}}
writeFileSync('packages/contracts/openapi.json',JSON.stringify({openapi:'3.1.0',info:{title:'WarmRelay',version:'1.0.0'},servers:[{url:'/api/v1'}],security:[{accessToken:[]}],paths,components:{securitySchemes:{accessToken:{type:'http',scheme:'bearer',bearerFormat:'JWT'}},schemas:{Result:fields('command','id','outcome'),Problem:fields('code','detail','requestId')}}},null,2)+'\n')
