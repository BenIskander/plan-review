using System;
using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using System.Threading;

class NativeConsole {
  [StructLayout(LayoutKind.Sequential)] struct COORD { public short X,Y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public short L,T,R,B; }
  [StructLayout(LayoutKind.Sequential)] struct INFO { public COORD Size,Cursor; public ushort Attr; public RECT Window; public COORD Max; }
  [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct KEY { public int Down; public ushort Repeat,VirtualKey,Scan; public char Char; public uint State; }
  [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct INPUT { public ushort Type; public KEY Key; }
  [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct START { public int cb; public string reserved,desktop,title; public int x,y,xs,ys,xc,yc,attr,flags; public short show,res; public IntPtr ptr,stdin,stdout,stderr; }
  [StructLayout(LayoutKind.Sequential)] struct PROC { public IntPtr process,thread; public int pid,tid; }
  [StructLayout(LayoutKind.Sequential)] struct LIMITS { public long processTime,jobTime; public uint flags; public UIntPtr min,max; public uint active; public UIntPtr affinity; public uint priority,scheduling; }
  [StructLayout(LayoutKind.Sequential)] struct IO { public ulong readOps,writeOps,otherOps,readBytes,writeBytes,otherBytes; }
  [StructLayout(LayoutKind.Sequential)] struct JOB { public LIMITS basic; public IO io; public UIntPtr processMemory,jobMemory,peakProcess,peakJob; }
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool CreateProcess(string app,StringBuilder cmd,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr env,string cwd,ref START si,out PROC pi);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int n);
  [DllImport("kernel32.dll",EntryPoint="CreateFileW",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateFile(string name,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
  [DllImport("kernel32.dll",EntryPoint="CreateJobObjectW",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr security,string name);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr job,int kind,ref JOB info,uint length);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr thread);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetConsoleScreenBufferInfo(IntPtr h,out INFO info);
  [DllImport("kernel32.dll",EntryPoint="ReadConsoleOutputCharacterW",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool ReadConsoleOutputCharacter(IntPtr h,[Out] char[] s,uint n,COORD p,out uint read);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool WriteConsoleInputW(IntPtr h,INPUT[] records,uint n,out uint written);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h,uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h,out uint code);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr h,uint code);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("user32.dll",EntryPoint="MapVirtualKeyW")] static extern uint MapVirtualKey(uint key,uint type);
  static IntPtr input,output;
  static int TimeoutMs() { int value; return int.TryParse(Environment.GetEnvironmentVariable("PLAN_REVIEW_CONSOLE_TIMEOUT_MS"),out value) && value>=1000 && value<=900000 ? value : 600000; }
  static IntPtr ConsoleHandle(string name) { IntPtr handle=CreateFile(name,0xc0000000,3,IntPtr.Zero,3,0,IntPtr.Zero); Check(handle!=new IntPtr(-1)); return handle; }
  static void Check(bool ok) { if(!ok) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
  static string Quote(string s) { return "\"" + s + "\""; }
  static PROC Launch(string app,string command,uint flags,bool hidden) {
    START s=new START(); s.cb=Marshal.SizeOf(s); if(hidden) {s.flags=1;s.show=0;}
    PROC p; Check(CreateProcess(app,new StringBuilder(command),IntPtr.Zero,IntPtr.Zero,false,flags,IntPtr.Zero,null,ref s,out p)); return p;
  }
  static void Key(char c,ushort vk) {
    KEY k=new KEY(); k.Down=1;k.Repeat=1;k.VirtualKey=vk;k.Scan=(ushort)MapVirtualKey(vk,0);k.Char=c;
    INPUT a=new INPUT();a.Type=1;a.Key=k;k.Down=0; INPUT b=a;b.Key=k;
    uint n; Check(WriteConsoleInputW(input,new INPUT[]{a,b},2,out n)); if(n!=2) throw new IOException("Incomplete console input");
  }
  static string Screen() {
    IntPtr h=output; INFO i; Check(GetConsoleScreenBufferInfo(h,out i));
    StringBuilder all=new StringBuilder();
    int rows=Math.Min(i.Size.Y,Math.Max(i.Cursor.Y+1,i.Window.B+1));
    for(short y=0;y<rows;y++) {
      char[] row=new char[i.Size.X]; uint n;
      COORD p=new COORD();p.Y=y; Check(ReadConsoleOutputCharacter(h,row,(uint)i.Size.X,p,out n));
      all.AppendLine(new string(row,0,(int)n).TrimEnd());
    }
    return all.ToString().TrimEnd();
  }
  static int Worker(string[] args) {
    string transcript=args[4], last="", saved=""; bool answered=false, ack=false;
    PROC p=new PROC(); bool launched=false; int result=1;
    try {
      input=ConsoleHandle("CONIN$");output=ConsoleHandle("CONOUT$");
      string cmd=Environment.GetEnvironmentVariable("ComSpec");
      p=Launch(cmd,Quote(cmd)+" /d /s /c \""+Quote(args[1])+" --directory "+Quote(args[2])+"\"",0,false); launched=true;
      DateTime end=DateTime.UtcNow.AddMilliseconds(TimeoutMs());
      while(DateTime.UtcNow<end) {
        string screen=Screen();
        if(screen!=last) { saved+=screen+"\r\n";last=screen; }
        if(!answered && screen.Contains("Choose 1, 2 or 3 [3]")) {
          if(args[3]=="reuse") Key('1',49);
          Key('\r',13); answered=true;
        }
        if(answered && !ack && screen.IndexOf("Press any key to continue",StringComparison.OrdinalIgnoreCase)>=0) { Key(' ',32);ack=true; }
        if(WaitForSingleObject(p.process,100)==0) {
          screen=Screen();if(screen!=last) saved+=screen+"\r\n";
          uint code;Check(GetExitCodeProcess(p.process,out code));result=unchecked((int)code);
          if(!answered && result==0) result=2;
          return result;
        }
      }
      saved+="\r\nConsole driver timed out.\r\n"; return 124;
    } catch(Exception e) {
      saved+="\r\nDriver error: "+e.ToString()+"\r\n"; return 1;
    } finally {
      if(launched) { if(WaitForSingleObject(p.process,0)!=0) TerminateProcess(p.process,124); CloseHandle(p.thread);CloseHandle(p.process); }
      File.WriteAllText(transcript,saved,new UTF8Encoding(false));
      if(input!=IntPtr.Zero) CloseHandle(input);if(output!=IntPtr.Zero) CloseHandle(output);
    }
  }
  static int Main(string[] args) {
    try {
      if(args.Length==5 && args[0]=="--worker") return Worker(args);
      if(args.Length!=4 || (args[2]!="skip" && args[2]!="reuse")) { Console.Error.WriteLine("Usage: native-console.exe <Install.cmd> <installation-directory> <skip|reuse> <UTF8-transcript-file>");return 2; }
      string exe=System.Reflection.Assembly.GetExecutingAssembly().Location;
      string command=Quote(exe)+" --worker "+Quote(Path.GetFullPath(args[0]))+" "+Quote(Path.GetFullPath(args[1]))+" "+args[2]+" "+Quote(Path.GetFullPath(args[3]));
      IntPtr job=CreateJobObject(IntPtr.Zero,null);Check(job!=IntPtr.Zero);
      PROC p=new PROC();bool launched=false;
      try {
        JOB limits=new JOB();limits.basic.flags=0x2000; // Kill only the owned process tree when this job closes.
        Check(SetInformationJobObject(job,9,ref limits,(uint)Marshal.SizeOf(limits)));
        p=Launch(exe,command,0x14,true);launched=true;
        Check(AssignProcessToJobObject(job,p.process));
        Check(ResumeThread(p.thread)!=0xffffffff);
        if(WaitForSingleObject(p.process,(uint)(TimeoutMs()+10000))!=0) return 124;
        uint code;Check(GetExitCodeProcess(p.process,out code));return unchecked((int)code);
      } finally {
        if(launched) { if(WaitForSingleObject(p.process,0)!=0) TerminateProcess(p.process,124);CloseHandle(p.thread);CloseHandle(p.process); }
        CloseHandle(job);
      }
    } catch(Exception e) { Console.Error.WriteLine(e.Message);return 1; }
  }
}
