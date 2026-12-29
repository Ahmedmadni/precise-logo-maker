package app.lovable.logogridstudio;

public class NativeDocumentPolicyTest {
    private static void check(boolean condition, String label) {
        if (!condition) throw new AssertionError(label);
    }
    public static void main(String[] args) {
        check(NativeDocumentPolicy.validFilename("شعار الشركة.pdf", "application/pdf"), "Arabic PDF must be allowed");
        check(NativeDocumentPolicy.validFilename("تصميم عربي.logo", "application/json"), "Arabic project must be allowed");
        check(NativeDocumentPolicy.validFilename("شعار-١.svg", "image/svg+xml"), "Arabic SVG must be allowed");
        check(NativeDocumentPolicy.validFilename("design.png", "image/png"), "PNG allowed");
        check(!NativeDocumentPolicy.validFilename("../wrong.pdf", "application/pdf"), "Reject slash");
        check(!NativeDocumentPolicy.validFilename("a\\wrong.pdf", "application/pdf"), "Reject backslash");
        check(!NativeDocumentPolicy.validFilename("a\u202E.pdf", "application/pdf"), "Reject bidi override");
        check(!NativeDocumentPolicy.validFilename(".pdf", "application/pdf"), "Reject missing name");
        check(!NativeDocumentPolicy.validFilename("bad.png", "application/pdf"), "Reject wrong extension");
        check(!NativeDocumentPolicy.validFilename("data.exe", "application/octet-stream"), "Reject unsupported MIME");
        check(!NativeDocumentPolicy.validFilename("a".repeat(100) + ".pdf", "application/pdf"), "Reject overlong filename");
        check(NativeDocumentPolicy.validDecodedLength("application/pdf", 32*1024*1024), "PDF export cap");
        check(!NativeDocumentPolicy.validDecodedLength("application/pdf", 32*1024*1024+1), "Reject oversized PDF");
        check(NativeDocumentPolicy.validDecodedLength("application/json", 24*1024*1024), "Project reopen cap");
        check(!NativeDocumentPolicy.validDecodedLength("application/json", 24*1024*1024+1), "Reject oversized JSON");
        check(NativeDocumentPolicy.validEncodedLength("application/pdf", (32*1024*1024L*4)/3+8), "PDF encoded cap");
        check(!NativeDocumentPolicy.validEncodedLength("application/json", (32*1024*1024L*4)/3+8), "JSON encoded cap");
        check(!NativeDocumentPolicy.validDecodedLength("application/pdf", 0), "Reject empty");
        System.out.println("PASS: 18 native document policy checks (Arabic names, PDF, exact MIME, size, invalid title)");
    }
}
