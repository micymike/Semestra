Add-Type @"
using System;
using System.Runtime.InteropServices;

public class CredentialManager {
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool CredRead(string target, int type, int reservedFlag, out IntPtr credentialHandle);

    [DllImport("advapi32.dll", SetLastError = true)]
    public static extern bool CredFree(IntPtr credentialHandle);

    public static string GetCredential(string target) {
        IntPtr credentialHandle;
        if (CredRead(target, 1, 0, out credentialHandle)) {
            try {
                // CREDENTIAL structure: Flags(4) + TargetName(8) + Type(4) + Comment(8) + LastWritten(8) + CredentialBlobSize(4) + CredentialBlob(8) + TargetAlias(8) + UserName(8)
                // Offset to CredentialBlobSize: 4+8+4+8+8 = 32
                int blobSize = Marshal.ReadInt32(credentialHandle, 32);
                // Offset to CredentialBlob: 36
                IntPtr blobPtr = Marshal.ReadIntPtr(credentialHandle, 36);
                // Offset to UserName: 36+8 = 44
                IntPtr userNamePtr = Marshal.ReadIntPtr(credentialHandle, 44);
                string userName = Marshal.PtrToStringUni(userNamePtr);
                byte[] blob = new byte[blobSize];
                Marshal.Copy(blobPtr, blob, 0, blobSize);
                string password = System.Text.Encoding.Unicode.GetString(blob);
                return password;
            } finally {
                CredFree(credentialHandle);
            }
        }
        return null;
    }
}
"@

$token = [CredentialManager]::GetCredential("Supabase CLI:supabase")
if ($token) {
    # Remove any null characters
    $token = $token -replace "`0", ""
    Write-Output $token
} else {
    Write-Output "ERROR: Could not retrieve token"
}