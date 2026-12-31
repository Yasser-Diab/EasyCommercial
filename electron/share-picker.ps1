$ErrorActionPreference = 'Stop'
$metadata = Join-Path $env:SystemRoot 'System32\WinMetadata'
$runtime = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
$references = @('System.dll','System.Core.dll','System.Windows.Forms.dll','System.Drawing.dll')
$references += @('System.Runtime.dll','System.Runtime.InteropServices.WindowsRuntime.dll','System.Runtime.WindowsRuntime.dll') | ForEach-Object { Join-Path $runtime $_ }
$references += @('Windows.ApplicationModel.winmd','Windows.Foundation.winmd','Windows.Storage.winmd') | ForEach-Object { Join-Path $metadata $_ }
$code = @'
using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Windows.Forms;
using Windows.ApplicationModel.DataTransfer;
using Windows.Storage;

[ComImport, Guid("3A3DCD6C-3EAB-43DC-BCDE-45671CE800C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IDataTransferManagerInterop {
    [return: MarshalAs(UnmanagedType.IUnknown)]
    object GetForWindow(IntPtr owner, ref Guid id);
    void ShowShareUIForWindow(IntPtr owner);
}

public class ECShare {
    public static void Run(string path, bool checkOnly) {
        using (var owner = new Form())
        using (var lifetime = new Timer()) {
            owner.ShowInTaskbar = false;
            owner.FormBorderStyle = FormBorderStyle.None;
            owner.Size = new System.Drawing.Size(1,1);
            owner.StartPosition = FormStartPosition.CenterScreen;
            owner.Opacity = 0;
            var factory = (IDataTransferManagerInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(DataTransferManager));
            var id = new Guid("a5caee9b-8708-49d1-8d36-67d25a8da00c");
            var manager = (DataTransferManager)factory.GetForWindow(owner.Handle, ref id);
            var operation = StorageFile.GetFileFromPathAsync(path);
            while (operation.Status == Windows.Foundation.AsyncStatus.Started) System.Threading.Thread.Sleep(5);
            var file = operation.GetResults();
            if (checkOnly) return;
            Exception failure = null;
            manager.DataRequested += (sender, args) => {
                try {
                    var data = args.Request.Data;
                    data.Properties.Title = Path.GetFileName(path);
                    data.SetStorageItems(new IStorageItem[] {file}, true);
                    data.ShareCanceled += (o,e) => owner.BeginInvoke(new Action(owner.Close));
                    data.ShareCompleted += (o,e) => owner.BeginInvoke(new Action(owner.Close));
                    Console.WriteLine("EC_SHARE_READY");
                    Console.Out.Flush();
                } catch(Exception error) {
                    failure = error;
                    owner.BeginInvoke(new Action(owner.Close));
                }
            };
            lifetime.Interval = 180000;
            lifetime.Tick += (sender,args) => owner.Close();
            owner.Shown += (sender,args) => {
                try {
                    owner.Activate();
                    lifetime.Start();
                    factory.ShowShareUIForWindow(owner.Handle);
                } catch(Exception error) {
                    failure = error;
                    owner.Close();
                }
            };
            Application.Run(owner);
            GC.KeepAlive(manager);
            if (failure != null) throw failure;
        }
    }
}
'@
$provider = New-Object Microsoft.CSharp.CSharpCodeProvider
$params = New-Object System.CodeDom.Compiler.CompilerParameters
$params.GenerateInMemory = $true
$params.ReferencedAssemblies.AddRange([string[]]$references)
$result = $provider.CompileAssemblyFromSource($params, $code)
if ($result.Errors.HasErrors) { throw ($result.Errors -join [Environment]::NewLine) }
$result.CompiledAssembly.GetType('ECShare')::Run($env:EC_SHARE_FILE, $env:EC_SHARE_CHECK -eq '1')

