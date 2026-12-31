package com.sherifalihassan.priceoffer;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name="ECUpdates")
public class ECUpdates extends Plugin {
    private final AtomicBoolean busy=new AtomicBoolean();
    private static final String SIGNER="498fc9a4d2a5f8c4ab024f3681d1fd9dc28fea04635ecc4af8431ad79c367519";
    private static final String LEGACY="47fcd0e9c4ae60266e8e063d27a2c68368d3d26fe30dab8afd4025f1dfa46256";
    private static final String FEED="https://easycommercial-updates.yasserdyabhgad1.workers.dev/";
    private static String hex(byte[] input){
        StringBuilder s=new StringBuilder();
        for(byte x:input)s.append(String.format(java.util.Locale.ROOT,"%02x",x&255));
        return s.toString();
    }
    private static String signer(PackageInfo p)throws Exception{
        if(p==null||p.signatures==null||p.signatures.length!=1)return "";
        return hex(MessageDigest.getInstance("SHA-256").digest(p.signatures[0].toByteArray()));
    }
    private PackageInfo current()throws Exception{
        return getContext().getPackageManager().getPackageInfo(getContext().getPackageName(),PackageManager.GET_SIGNATURES);
    }
    @PluginMethod public void device(PluginCall call){
        try{
            PackageInfo p=current();
            JSObject data=new JSObject();
            data.put("version",p.versionName);data.put("code",p.versionCode);
            String identity=signer(p);
            data.put("compatibleSigner",SIGNER.equals(identity)||LEGACY.equals(identity));
            data.put("androidTrack",LEGACY.equals(identity)?"legacy":"android");
            call.resolve(data);
        }catch(Exception e){call.reject("Cannot inspect installed EC version",e);}
    }
    private boolean valid(File f,String sha,int size)throws Exception{
        if(!f.isFile()||f.length()!=size)return false;
        MessageDigest md=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(f)){
            byte[] b=new byte[65536];int n;
            while((n=in.read(b))!=-1)md.update(b,0,n);
        }
        return hex(md.digest()).equals(sha);
    }
    private void download(URL url,File f,int size,int attempt)throws Exception{
        long offset=f.length();
        if(offset>=size)offset=0;
        HttpURLConnection con=(HttpURLConnection)url.openConnection();
        con.setConnectTimeout(12000);con.setReadTimeout(30000);con.setInstanceFollowRedirects(false);
        con.setRequestProperty("Accept-Encoding","identity");
        if(offset>0)con.setRequestProperty("Range","bytes="+offset+"-");
        try{
            int status=con.getResponseCode();
            if(status==200)offset=0;
            else if(status!=206||!("bytes "+offset+"-"+(size-1)+"/"+size).equals(con.getHeaderField("Content-Range")))throw new IOException("Unexpected update response");
            try(InputStream in=con.getInputStream();OutputStream out=new FileOutputStream(f,offset>0)){
                byte[] buf=new byte[65536];int n;
                long then=System.currentTimeMillis(),prev=offset;
                while((n=in.read(buf))!=-1){
                    offset+=n;if(offset>size)throw new IOException("Incorrect size");
                    out.write(buf,0,n);
                    long now=System.currentTimeMillis();
                    if(now-then>=350||offset==size){
                        long speed=1000*(offset-prev)/Math.max(1,now-then);
                        JSObject event=new JSObject();event.put("downloadPercent",100.0*offset/size);
                        event.put("bytesPerSecond",speed);event.put("remaining",(size-offset)/Math.max(1,speed));
                        event.put("attempt",attempt);
                        notifyListeners("progress",event);
                        then=now;prev=offset;
                    }
                }
            }
        }finally{con.disconnect();}
    }
    @PluginMethod public void prepare(PluginCall call){
        if(!busy.compareAndSet(false,true)){call.reject("Download in progress");return;}
        new Thread(()->{
            try{
                String version=call.getString("version",""),sha=call.getString("sha256","");
                int size=call.getInt("size",0),code=call.getInt("code",0);
                PackageInfo installed=current();
                String identity=signer(installed);
                boolean legacy=LEGACY.equals(identity);
                if(!SIGNER.equals(identity)&&!legacy)throw new IOException("Migration required for this signing identity");
                if(!version.matches("[0-9]{1,3}\\.[0-9]{1,3}\\.[0-9]{1,3}")||code<=installed.versionCode||
                    !sha.matches("[0-9a-f]{64}")||size<1||size>250000000)throw new IOException("Invalid release");
                String name=(legacy?"EasyCommercial-Android-Legacy-v":"EasyCommercial-Android-v")+version+".apk";
                File file=new File(getContext().getCacheDir(),"ec-"+sha+".apk");
                if(!call.getBoolean("install",false)){
                    for(int i=1;i<=4&&!valid(file,sha,size);i++){
                        String cache=call.getString("cacheBase","");
                        URL url=new URL(FEED+name);
                        if(i==1&&!cache.isEmpty()){
                            URL local=new URL(cache+name);
                            if((local.getProtocol().equals("http")||local.getProtocol().equals("https"))&&local.getPath().matches("/api/update/cache/[0-9a-f]{40}/"+java.util.regex.Pattern.quote(name)))url=local;
                        }
                        try{download(url,file,size,i);}catch(IOException e){if(i==4)throw e;}
                        if(!valid(file,sha,size))Thread.sleep(500L<<i);
                    }
                }
                if(!valid(file,sha,size))throw new IOException("Download incomplete or changed");
                PackageInfo apk=getContext().getPackageManager().getPackageArchiveInfo(file.getPath(),PackageManager.GET_SIGNATURES);
                if(apk==null||!installed.packageName.equals(apk.packageName)||apk.versionCode!=code||!version.equals(apk.versionName)||!identity.equals(signer(apk)))throw new IOException("Unexpected package or signer");
                if(!call.getBoolean("install",false)){call.resolve();return;}
                getActivity().runOnUiThread(()->{
                    try{
                        boolean blocked=Build.VERSION.SDK_INT>=26&&!getContext().getPackageManager().canRequestPackageInstalls();
                        if(blocked)getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+installed.packageName)));
                        else{
                            Uri uri=FileProvider.getUriForFile(getContext(),installed.packageName+".fileprovider",file);
                            Intent open=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            getActivity().startActivity(open);
                        }
                        JSObject result=new JSObject();result.put("permissionRequired",blocked);call.resolve(result);
                    }catch(Exception e){call.reject("Cannot open Android installer",e);}
                });
            }catch(Exception e){call.reject(e.getMessage(),e);}
            finally{busy.set(false);}
        },"ec-update").start();
    }
}
