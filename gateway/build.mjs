import {cp,copyFile} from 'node:fs/promises';
await cp('../docs','dist',{recursive:true});
await copyFile('route.mjs','dist/_worker.js');
