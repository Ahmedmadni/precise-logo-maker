package app.lovable.logogridstudio;

import java.util.regex.Pattern;

/** Pure document-picker validation: no Android dependencies, no broad file access. */
final class NativeDocumentPolicy {
    static final int MAX_SAVE_BYTES = 32 * 1024 * 1024;
    static final int MAX_OPEN_BYTES = 24 * 1024 * 1024;
    private static final Pattern SAFE_FILENAME = Pattern.compile("[\\p{L}\\p{M}\\p{N} ._-]+");

    static String extension(String mimeType) {
        if (mimeType == null) return null;
        switch (mimeType) {
            case "image/png": return ".png";
            case "image/svg+xml": return ".svg";
            case "application/pdf": return ".pdf";
            case "application/json": return ".logo";
            default: return null;
        }
    }
    static int maxBytes(String mimeType) {
        if (extension(mimeType) == null) return 0;
        return "application/json".equals(mimeType) ? MAX_OPEN_BYTES : MAX_SAVE_BYTES;
    }
    static boolean validFilename(String filename, String mimeType) {
        String ext = extension(mimeType);
        if (filename == null || ext == null || filename.length() <= ext.length() || filename.length() > 100 ||
                filename.startsWith(".") || filename.startsWith(" ") || !filename.endsWith(ext)) return false;
        return SAFE_FILENAME.matcher(filename).matches();
    }
    static boolean validEncodedLength(String mimeType, long encodedLength) {
        int limit = maxBytes(mimeType);
        return limit > 0 && encodedLength > 0 && encodedLength <= ((limit * 4L) / 3L) + 16L;
    }
    static boolean validDecodedLength(String mimeType, int bytes) {
        int limit = maxBytes(mimeType);
        return bytes > 0 && limit > 0 && bytes <= limit;
    }
}
