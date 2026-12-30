#if os(WASI)
import JavaScriptKit
import PackdownWeb

@main struct PackdownDemo {
    @MainActor private static var mountCallback: JSClosure?

    @MainActor static func main() {
        let mount = JSClosure { arguments in
            guard let root = arguments.first?.object, root.isConnected.boolean == true else { return .undefined }
            MarkdownEditor.mount(root, options: arguments.dropFirst().first ?? .null)
            return .undefined
        }
        mountCallback = mount
        JSObject.global.packdownMount = .object(mount)

    }
}
#if hasFeature(Embedded)
import _CJavaScriptKit

// Embedded Swift specializes library code into the executable. Explicitly
// export the JavaScriptKit callback entry points from this demo executable.
@_expose(wasm, "swjs_call_host_function")
public func embeddedCallHostFunction(
    _ host: JavaScriptHostFuncRef, _ argv: UnsafePointer<RawJSValue>,
    _ argc: Int32, _ callback: JavaScriptObjectRef
) -> Bool {
    JavaScriptKit._swjs_call_host_function(host, argv, argc, callback)
}

@_expose(wasm, "swjs_free_host_function")
public func embeddedFreeHostFunction(_ host: JavaScriptHostFuncRef) {
    JavaScriptKit._swjs_free_host_function(host)
}

@_expose(wasm, "swjs_library_features")
public func embeddedLibraryFeatures() -> Int32 {
    JavaScriptKit._swjs_library_features()
}
#endif

#else
@main struct PackdownDemo {
    static func main() {}
}
#endif
