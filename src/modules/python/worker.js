(() => {
  const maxOutput = 16000, maxSource = 256 * 1024, maxFiles = 24;
  const packageNames = ['numpy','pillow','sympy','mpmath','tzdata'];
  const stringify = JSON.stringify, parse = JSON.parse;
  let send, pyodide, prepare, flushPython, dispatchTk, resetTk, available = [];
  let running = false, dispatching = false, inputReply, tkReply, stdin = [], tkEvents = [];
  let waitedForInput = false;
  let interactive = false, interactiveInput = false, workspaceId = 0;
  let outputLeft = maxOutput, outputLimited = false, outputTimer, outputOffset = 0;
  let pendingView, viewTimer;
  const output = [];
  const decoders = new Map(['stdout','stderr','input'].map(key=>[key,new TextDecoder()]));
  const encoder = new TextEncoder();

  function cleanError(error) {
    return String(error?.message || error).trim().slice(0,10000);
  }
  function flushOutput() {
    clearTimeout(outputTimer);
    outputTimer = undefined;
    for (const chunk of output) if (chunk.text) send(chunk);
    output.length = 0;
  }
  function addOutput(stream,text) {
    outputOffset += text.length;
    const last = output.at(-1);
    if (last?.stream === stream) last.text += text;
    else if (text) output.push({type:'output',stream,text});
  }
  function write(stream, bytes) {
    const allowed = Math.min(bytes.byteLength, outputLeft);
    if (allowed) {
      outputLeft -= allowed;
      const chunk = decoders.get(stream).decode(bytes.subarray(0,allowed),{stream:true});
      addOutput(stream,chunk);
      if (!outputTimer) outputTimer = setTimeout(flushOutput,40);
    }
    if (allowed < bytes.byteLength && !outputLimited) {
      outputLimited = true;
      flushOutput();
      addOutput('stderr','\n[Вивід скорочено.]\n');
      flushOutput();
    }
    return bytes.byteLength;
  }
  function finishOutput() {
    try { flushPython?.(); } catch { /* A program may close its streams. */ }
    for (const [stream,decoder] of decoders) {
      const tail = decoder.decode();
      if (tail && !outputLimited) addOutput(stream,tail);
    }
    flushOutput();
  }

  function nextInput(prompt) {
    if ((!running && !dispatching) || inputReply) return Promise.resolve();
    return new Promise(resolve => {
      inputReply = resolve;
      waitedForInput = true;
      flushOutput();
      flushTk();
      send({type:'input',prompt:String(prompt).slice(0,500)});
    });
  }
  function publishTk(text) {
    if (typeof text !== 'string' || text.length > 512 * 1024) return;
    const model = parse(text);
    if (!Array.isArray(model?.windows)) return;
    interactive = model.windows.length > 0 || !!model.dialog;
    pendingView = model;
    if (!viewTimer) viewTimer = setTimeout(flushTk,16);
  }
  function flushTk() {
    clearTimeout(viewTimer);
    viewTimer = undefined;
    if (!pendingView) return;
    send({type:'tk',model:pendingView});
    pendingView = undefined;
  }
  function wakeTk() {
    if (!tkReply) return;
    const resolve = tkReply;
    tkReply = undefined;
    resolve('{}');
  }
  function nextTkEvent() {
    flushTk();
    const message = tkEvents.shift();
    if (message) return Promise.resolve(stringify(message));
    return new Promise(resolve => { tkReply = resolve; });
  }
  function deliverTk(event) {
    if (!interactive || !Number.isSafeInteger(event.id) || event.id < 1
      || typeof event.event !== 'string' || event.event.length > 32) return;
    const bounded = {type:'tk-event',id:event.id,event:event.event};
    if (typeof event.value === 'string') bounded.value = event.value.slice(0,20000);
    else if (typeof event.value === 'boolean' || Number.isFinite(event.value)) bounded.value = event.value;
    else if (Array.isArray(event.value)) bounded.value = event.value.slice(0,250).filter(Number.isSafeInteger);
    if (typeof event.key === 'string') bounded.key = event.key.slice(0,32);
    if (Number.isFinite(event.x)) bounded.x = event.x;
    if (Number.isFinite(event.y)) bounded.y = event.y;
    for (const name of ['button','cursor','revision']) if (Number.isSafeInteger(event[name])) bounded[name] = event[name];
    if (tkReply) {
      const resolve = tkReply;
      tkReply = undefined;
      resolve(stringify(bounded));
    } else if (tkEvents.length < 50) {
      tkEvents.push(bounded);
      void processTk();
    }
  }
  async function processTk() {
    if (running || dispatching || !interactive || !tkEvents.length) return;
    dispatching = true;
    waitedForInput = false;
    let ok = true;
    try {
      while (interactive && tkEvents.length) {
        const event = stringify(tkEvents.shift());
        if (interactiveInput) await dispatchTk.callPromising(event);
        else dispatchTk(event);
      }
    } catch (error) {
      ok = false;
      finishOutput();
      send({type:'output',stream:'stderr',text:cleanError(error)+'\n'});
    } finally {
      dispatching = false;
      inputReply = undefined;
      finishOutput();
      flushTk();
      if (waitedForInput || !interactive) send({type:'done',ok,interactive});
    }
  }
  function validFileName(name) {
    return typeof name === 'string' && name.length >= 4 && name.length <= 128
      && !/[\\/\u0000-\u001f\u007f]/.test(name) && /\.(py|txt|csv|json)$/i.test(name);
  }
  // Only offer changed, direct text files compatible with the project format.
  // Do not follow a replaced working directory, links or generated subdirectories.
  function results(directory, sources) {
    const fs = pyodide.FS, files = [];
    const decoder = new TextDecoder('utf-8',{fatal:true});
    let remaining = 400000;
    try {
      if (!fs.isDir(fs.lstat(directory).mode)) return files;
      for (const name of fs.readdir(directory)) {
        if (files.length >= 16) break;
        if (!/^[\p{L}\p{N}_][\p{L}\p{N}_. -]{0,74}\.(?:py|txt|csv|json)$/iu.test(name)) continue;
        const path = directory+'/'+name;
        try {
          const info = fs.lstat(path);
          if (!fs.isFile(info.mode) || info.size > 600000) continue;
          const text = decoder.decode(fs.readFile(path));
          if (text === sources.get(name) || text.includes('\0') || text.length > Math.min(160000,remaining)) continue;
          remaining -= text.length;
          files.push({name,text});
        } catch { /* Non-UTF-8 or inaccessible output. */ }
      }
    } catch { /* The program may have removed its working directory. */ }
    return files;
  }

  async function run(message) {
    if (running || dispatching) {
      send({type:'error',fatal:false,message:'Дочекайся завершення поточної дії.'});
      return;
    }
    running = true;
    stdin = [];
    tkEvents = [];
    interactive = false;
    outputLeft = maxOutput;
    outputOffset = 0;
    outputLimited = false;
    const debug = message.debug === true, testing = message.testing === true;
    const name = validFileName(message.name) && /\.py$/i.test(message.name) ? message.name : 'main.py';
    let ok = false, report, directory, sources;
    try {
      const {code} = message;
      if (typeof code !== 'string' || code.length > maxSource) {
        throw new Error('Програма перевищує допустимий розмір.');
      }
      if (Array.isArray(message.stdin)) {
        stdin = message.stdin.slice(0,400).filter(value => typeof value === 'string').map(value => value.slice(0,8192));
      }
      sources = new Map([[name,code]]);
      let size = code.length;
      const files = Array.isArray(message.files) ? message.files : [];
      if (files.length > maxFiles) throw new Error('Забагато файлів у проєкті.');
      for (const aux of files) {
        if (!validFileName(aux?.name) || sources.has(aux.name) || typeof aux.text !== 'string'
          || aux.text.length > maxSource || (size += aux.text.length) > 4 * maxSource) {
          throw new Error('Перевір назви та обсяг доданих файлів Python.');
        }
        sources.set(aux.name,aux.text);
      }
      directory = '/tmp/classroom-project-'+(++workspaceId);
      pyodide.FS.mkdirTree(directory);
      for (const [key,text] of sources) pyodide.FS.writeFile(directory+'/'+key,text);
      const globals = prepare(directory,name,code,debug,testing);
      try {
        report = parse(await pyodide.runPythonAsync('await _execute(_code, _path, _debug)',{globals}));
      } finally {
        globals.destroy();
      }
      ok = !report.diagnostic;
    } catch (error) {
      const detail = cleanError(error);
      report = {diagnostic:{name:'RuntimeError',message:detail.split('\n').at(-1),file:name,line:0,column:0,detail}};
    } finally {
      if (!ok) { try { resetTk?.(); } catch { /* The student can restart the program. */ } }
      running = false;
      tkReply = inputReply = undefined;
      finishOutput();
      flushTk();
      if (debug) send({type:'trace',frames:report?.frames??[],truncated:!!report?.truncated});
      if (report?.diagnostic) send({type:'diagnostic',...report.diagnostic});
      if(!testing)send({type:'files',files:directory ? results(directory,sources) : []});
      send({type:'done',ok,interactive});
      void processTk();
    }
  }
  function receive({data}) {
    if (!data || typeof data !== 'object') return;
    if (data.type === 'run') void run(data);
    if (data.type === 'tk-event') deliverTk(data);
    if (data.type === 'input' && inputReply) {
      const resolve = inputReply;
      inputReply = undefined;
      resolve(data.value == null ? undefined : String(data.value).slice(0,8192));
    }
  }

  // The opaque iframe cannot access the parent origin's CacheStorage or Blob URLs.
  // Create both script URLs here, and supply the bundled loader's data requests
  // from the tab's immutable Blobs only during bootstrap, before any user code.
  async function loadRuntime(indexURL, runtime) {
    const script = name => URL.createObjectURL(runtime[name].slice(0,undefined,'text/javascript'));
    const moduleURL = script('pyodide.mjs'), asmURL = script('pyodide.asm.js');
    const fetchFile = self.fetch;
    try {
      const {loadPyodide} = await import(moduleURL);
      importScripts(asmURL);
      self.fetch = async (url,options) => {
        const href = String(url);
        if (href === indexURL+'pyodide.asm.wasm') {
          return new Response(runtime['pyodide.asm.wasm'],{headers:{'Content-Type':'application/wasm'}});
        }
        if (href === indexURL+'python_stdlib.zip') return new Response(runtime['python_stdlib.zip']);
        return fetchFile.call(self,url,options);
      };
      const lockFileContents = JSON.parse(await runtime['classroom-lock.json'].text());
      return await loadPyodide({indexURL,lockFileContents,packageBaseUrl:indexURL});
    } finally {
      self.fetch = fetchFile;
      URL.revokeObjectURL(moduleURL);
      URL.revokeObjectURL(asmURL);
    }
  }

  async function initialize(assets, port) {
    send = port.postMessage.bind(port);
    try {
      const {indexURL,tkSource,packages} = assets || {};
      pyodide = await loadRuntime(indexURL,assets.runtime);
      pyodide.setStdout({write:bytes=>write('stdout',bytes)});
      pyodide.setStderr({write:bytes=>write('stderr',bytes)});
      pyodide.setStdin({stdin:()=>stdin.shift()});
      const bridge = {publish:publishTk,nextEvent:nextTkEvent,wake:wakeTk};
      pyodide.registerJsModule('_school_tk',bridge);
      pyodide.registerJsModule('_school_runtime',{
        ask:nextInput,read:()=>stdin.shift(),offset:()=>outputOffset,
        echo:(prompt,value)=>write('input',encoder.encode(prompt+value+'\n'))
      });
      pyodide.FS.mkdirTree('/classroom-support');
      pyodide.FS.writeFile('/classroom-support/tkinter.py',tkSource);
      const globals = pyodide.runPython('{}');
      try {
        pyodide.runPython(`
import builtins as _builtins
import os as _os
import sys as _sys
import shutil as _shutil
import ast as _ast
import json as _json
import traceback as _traceback
from itertools import islice as _islice
from pyodide.ffi import can_run_sync as _can_run_sync, run_sync as _run_sync
from _school_runtime import ask as _ask, read as _read, echo as _echo, offset as _offset

_sys.path.insert(0, "/classroom-support")
import tkinter as _tk
_paths = tuple(_sys.path)
_stdin, _stdout, _stderr = _sys.stdin, _sys.stdout, _sys.stderr
_previous_directory = None
_testing = False

def _input(prompt=""):
    prompt = str(prompt)
    value = _read()
    if not _testing:
        _stdout.flush()
    if value is None and not _testing and _can_run_sync():
        value = _run_sync(_ask(prompt))
    if value is None:
        raise EOFError("Бракує даних для input(). Додай по одному рядку на кожен запит.")
    if not _testing:
        _echo(prompt, value)
    return value

def _prepare(directory, name, code, debug, testing):
    global _previous_directory, _testing
    _testing = testing
    _sys.stdin, _sys.stdout, _sys.stderr = _stdin, _stdout, _stderr
    _tk._reset()
    if _previous_directory:
        _os.chdir("/home/pyodide")
        for _name, _module in list(_sys.modules.items()):
            _file = getattr(_module, "__file__", None)
            if isinstance(_file, str) and _file.startswith(_previous_directory + "/"):
                _sys.modules.pop(_name, None)
        _shutil.rmtree(_previous_directory, ignore_errors=True)
    _previous_directory = directory
    _os.chdir(directory)
    _sys.path = [directory, *_paths]
    _sys.argv = [name]
    _builtins.input = _input
    return {"_execute": _execute, "_path": directory + "/" + name, "_code": code, "_debug": debug}

def _diagnostic(error, path):
    prefix = _os.path.dirname(path) + "/"
    summary = _traceback.TracebackException.from_exception(error, limit=-80)
    if summary.stack and summary.stack[0].name == "_execute":
        del summary.stack[0]
    file, line, column = path, 0, 0
    for item in reversed(summary.stack):
        if item.filename.startswith(prefix):
            file, line = item.filename, item.lineno
            # Python stores runtime columns as UTF-8 byte offsets. The editor uses UTF-16.
            source = _traceback.linecache.getline(file, line)
            start = source.encode()[:item.colno or 0].decode(errors="ignore")
            column = len(start.encode("utf-16-le")) // 2 + 1
            break
    if isinstance(error, SyntaxError) and (error.filename or "").startswith(prefix):
        file, line = error.filename, error.lineno or 0
        start = (error.text or "")[:max(0, (error.offset or 1) - 1)]
        column = len(start.encode("utf-16-le")) // 2 + 1
    message = error.msg if isinstance(error, SyntaxError) else str(error)
    return {"name":type(error).__name__, "message":message.replace(prefix, "")[:500],
            "file":_os.path.basename(file), "line":line, "column":column,
            "detail":"".join(summary.format()).replace(prefix, "")[-10000:]}

# Only inspect known built-ins. A student's __repr__ may itself change the program.
def _preview(value, depth=0):
    kind = type(value)
    if kind is str or kind is bytes:
        return repr(value[:80]) + ("…" if len(value) > 80 else "")
    if kind is int and value.bit_length() > 512:
        return "<велике ціле число>"
    if kind in (int, float, complex, bool, range, type(None)):
        return repr(value)
    if depth < 2 and kind in (list, tuple, set, dict):
        left, right = ("[","]") if kind is list else ("(",")") if kind is tuple else ("{","}")
        if kind is set and not value:
            return "set()"
        if kind is dict:
            items = [_preview(k,depth+1)+": "+_preview(v,depth+1) for k,v in _islice(value.items(),6)]
        else:
            items = [_preview(v,depth+1) for v in _islice(value,6)]
        if len(value) > 6:
            items.append("…")
        return left + ", ".join(items) + ("," if kind is tuple and len(value) == 1 else "") + right
    return "<" + kind.__name__ + ">"

def _snapshot(frame):
    values = []
    for key, value in frame.f_locals.items():
        if not isinstance(key, str) or key.startswith("__") or callable(value) or type(value) is type(_sys):
            continue
        text = _preview(value)
        values.append({"name":key[:64], "type":type(value).__name__[:48],
                       "value":text[:119]+"…" if len(text)>120 else text})
        if len(values) == 20:
            break
    return values

class TraceLimit(BaseException):
    pass

class _Recorder:
    def __init__(self, path):
        self.prefix = _os.path.dirname(path) + "/"
        self.frames = []
        self.pending = {}
        self.truncated = False

    def __call__(self, frame, event, arg):
        filename = frame.f_code.co_filename
        if not filename.startswith(self.prefix):
            return None
        if event not in ("line","return"):
            return self
        # "line" is delivered before execution. Finish the previous line in that
        # particular frame, so nested calls and imports keep their own locals.
        previous = self.pending.pop(frame, None)
        if previous and len(self.frames) < 500:
            if not _stdout.closed:
                _stdout.flush()
            self.frames.append({"file":_os.path.basename(filename),"line":previous,
                                "vars":_snapshot(frame),"offset":_offset()})
        if event == "line":
            if len(self.frames) + len(self.pending) >= 500:
                self.truncated = True
                raise TraceLimit("Досягнуто межі у 500 кроків. Перевір умову циклу або запусти програму без запису кроків.")
            self.pending[frame] = frame.f_lineno
        return self

async def _execute(code, path, debug):
    namespace = {"__name__": "__main__", "__file__": path}
    recorder = _Recorder(path) if debug else None
    report = {}
    try:
        compiled = compile(code, path, "exec", flags=_ast.PyCF_ALLOW_TOP_LEVEL_AWAIT, dont_inherit=True)
        if recorder:
            _sys.settrace(recorder)
        try:
            result = eval(compiled, namespace)
            if result is not None:
                await result
        finally:
            _sys.settrace(None)
    except BaseException as error:
        report["diagnostic"] = _diagnostic(error, path)
    if recorder:
        report.update(frames=recorder.frames, truncated=recorder.truncated)
        recorder.pending.clear()
    return _json.dumps(report)

def _flush():
    _tk._flush()
    _stdout.flush()
    _stderr.flush()

_dispatch_tk = _tk._dispatch
_reset_tk = _tk._reset
`,{globals});
        prepare = globals.get('_prepare');
        flushPython = globals.get('_flush');
        dispatchTk = globals.get('_dispatch_tk');
        resetTk = globals.get('_reset_tk');
      } finally {
        globals.destroy();
      }
      interactiveInput = await pyodide.runPythonAsync('from pyodide.ffi import can_run_sync; can_run_sync()');
      const requested = packageNames.filter(name=>Array.isArray(packages)&&packages.includes(name)
        && Object.hasOwn(pyodide.lockfile.packages,name));
      const isLoaded = name=>Object.hasOwn(pyodide.loadedPackages,pyodide.lockfile.packages[name]?.name??name);
      for (const name of requested) {
        if (isLoaded(name)) continue;
        send({type:'status',message:'Підключаємо бібліотеку '+name+'…'});
        try {
          await pyodide.loadPackage(name,{messageCallback:()=>{},errorCallback:()=>{}});
        } catch { /* Keep the base interpreter usable; report missing packages below. */ }
      }
      available = packageNames.filter(isLoaded);
      finishOutput();
      port.addEventListener('message',receive);
      port.start();
      send({type:'ready',version:pyodide.runPython('import sys; sys.version.split()[0]'),interactiveInput,packages:available,
        failedPackages:requested.filter(name=>!available.includes(name))});
    } catch (error) {
      send({type:'error',message:cleanError(error),fatal:true});
    }
  }

  addEventListener('message',function connect({data}) {
    if (data?.type !== 'connect' || !data.port) return;
    removeEventListener('message',connect);
    void initialize(data.assets,data.port);
  });
})();
