# Servidor mínimo de solo lectura del archivo de fotos crudas del PC (servicio archivo-pc del compose).
# Habla como la función Edge "archivo": GET /?lista=1[&desde=YYYY-MM-DD] -> {"ficheros":[{"f":ruta,"n":bytes},...]}
#                                       GET /?f=<ruta>                    -> los bytes del fichero
# Rutas: crudo/<fuente>/<YYYY-MM-DD>/<HHMM>.(completa|delta).json.gz dentro de la carpeta que se le pasa (/archivo).
# Solo escucha dentro de la red de Docker (no publica puertos). Uso: python servidor.py /archivo
import json
import os
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

RAIZ = sys.argv[1] if len(sys.argv) > 1 else "/archivo"
RE_DIA = re.compile(r"^\d{4}-\d{2}-\d{2}$")
RE_FUENTE = re.compile(r"^\d{3}[ic]$")
RE_NOM = re.compile(r"^\d{4}\.(completa|delta)\.json\.gz$")
RE_RUTA = re.compile(r"^crudo/\d{3}[ic]/\d{4}-\d{2}-\d{2}/\d{4}\.(completa|delta)\.json\.gz$")



def lista(desde):
    out = []
    crudo = os.path.join(RAIZ, "crudo")
    if not os.path.isdir(crudo):
        return out
    for fuente in sorted(os.listdir(crudo)):
        if not RE_FUENTE.match(fuente):
            continue
        for dia in sorted(os.listdir(os.path.join(crudo, fuente))):
            if not RE_DIA.match(dia) or (desde and dia < desde):
                continue
            carpeta = os.path.join(crudo, fuente, dia)
            for nom in sorted(os.listdir(carpeta)):
                if RE_NOM.match(nom):
                    out.append({"f": "crudo/%s/%s/%s" % (fuente, dia, nom), "n": os.path.getsize(os.path.join(carpeta, nom))})
    return out


class H(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def responder(self, codigo, tipo, cuerpo):
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(cuerpo)))
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        try:
            if q.get("lista") == ["1"]:
                desde = (q.get("desde") or [""])[0]
                if desde and not RE_DIA.match(desde):
                    return self.responder(400, "text/plain", b"desde?")
                return self.responder(200, "application/json", json.dumps({"ficheros": lista(desde)}).encode())
            if "f" in q:
                ruta = q["f"][0]
                if not RE_RUTA.match(ruta):
                    return self.responder(400, "text/plain", b"ruta?")
                p = os.path.join(RAIZ, ruta)
                if not os.path.isfile(p):
                    return self.responder(404, "text/plain", b"no existe")
                with open(p, "rb") as f:
                    return self.responder(200, "application/octet-stream", f.read())
            return self.responder(400, "text/plain", b"peticion?")
        except Exception as e:  # noqa: BLE001
            print("error:", e, flush=True)
            return self.responder(500, "text/plain", b"error")

    def log_message(self, fmt, *args):
        pass


if __name__ == "__main__":
    print("archivo-pc sirviendo", RAIZ, "en :8080", flush=True)
    ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
