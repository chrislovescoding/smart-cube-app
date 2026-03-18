"""
Simple HTTPS server for CubeFlow
Web Bluetooth requires HTTPS or localhost
"""

import http.server
import ssl
import os
import sys

# Change to website directory
os.chdir(os.path.dirname(os.path.abspath(__file__)))

PORT = 8443

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        # Only log errors, not every request
        if '404' in str(args) or '500' in str(args):
            super().log_message(format, *args)

def main():
    print("=" * 50)
    print("  CubeFlow Local Server")
    print("=" * 50)
    print(f"\n  Starting server on port {PORT}...")
    print(f"\n  Open in Chrome or Edge:")
    print(f"  -> http://localhost:{PORT}")
    print(f"\n  Press Ctrl+C to stop")
    print("=" * 50 + "\n")
    
    # Use simple HTTP (localhost is allowed for Web Bluetooth)
    handler = http.server.SimpleHTTPRequestHandler
    
    with http.server.HTTPServer(("", PORT), handler) as httpd:
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n\nServer stopped.")

if __name__ == "__main__":
    main()



