using System;
using System.Runtime.InteropServices;
using System.Text;

public class CredRead {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIAL {
        public uint Flags;
        public string TargetName;
        public uint Type;
        public string Comment;
        public long LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool CredReadW(string target, uint type, uint reservedFlag, out IntPtr credentialHandle);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool CredFree(IntPtr credentialHandle);

    public static void Main() {
        IntPtr credHandle;
        if (CredReadW("Supabase CLI:supabase", 1, 0, out credHandle)) {
            try {
                CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(credHandle, typeof(CREDENTIAL));
                byte[] blob = new byte[cred.CredentialBlobSize];
                Marshal.Copy(cred.CredentialBlob, blob, 0, (int)cred.CredentialBlobSize);
                string password = Encoding.Unicode.GetString(blob).TrimEnd('\0');
                Console.Write(password);
            } finally {
                CredFree(credHandle);
            }
        } else {
            Console.Error.WriteLine("Failed to read credential");
        }
    }
}