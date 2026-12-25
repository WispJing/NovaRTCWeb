/*eslint-disable block-scoped-var, id-length, no-control-regex, no-magic-numbers, no-prototype-builtins, no-redeclare, no-shadow, no-var, sort-vars*/
import * as $protobuf from "protobufjs/minimal";

const $Reader = $protobuf.Reader, $Writer = $protobuf.Writer, $util = $protobuf.util;

const $root = $protobuf.roots["default"] || ($protobuf.roots["default"] = {});

export const io = $root.io = (() => {

    const io = {};

    io.github = (function() {

        const github = {};

        github.xiaotang = (function() {

            const xiaotang = {};

            xiaotang.novartc = (function() {

                const novartc = {};

                novartc.server = (function() {

                    const server = {};

                    server.proto = (function() {

                        const proto = {};

                        proto.MessageType = (function() {
                            const valuesById = {}, values = Object.create(valuesById);
                            values[valuesById[0] = "TEXT"] = 0;
                            values[valuesById[1] = "IMAGE"] = 1;
                            values[valuesById[2] = "VIDEO"] = 2;
                            values[valuesById[3] = "AUDIO"] = 3;
                            values[valuesById[4] = "FILE"] = 4;
                            values[valuesById[5] = "TEXT_AND_IMAGE"] = 5;
                            values[valuesById[6] = "SYSTEM"] = 6;
                            values[valuesById[7] = "PING"] = 7;
                            values[valuesById[8] = "PONG"] = 8;
                            values[valuesById[9] = "AUTH"] = 9;
                            values[valuesById[10] = "PRESENCE"] = 10;
                            values[valuesById[11] = "FRIEND_REQUEST"] = 11;
                            values[valuesById[12] = "RECALL"] = 12;
                            values[valuesById[13] = "DELIVERY_ACK"] = 13;
                            values[valuesById[14] = "SOCIAL_EVENT"] = 14;
                            values[valuesById[15] = "SOCIAL_SUBSCRIBE"] = 15;
                            return values;
                        })();

                        proto.PresenceStatus = (function() {
                            const valuesById = {}, values = Object.create(valuesById);
                            values[valuesById[0] = "ONLINE"] = 0;
                            values[valuesById[1] = "OFFLINE"] = 1;
                            values[valuesById[2] = "BUSY"] = 2;
                            values[valuesById[3] = "AWAY"] = 3;
                            values[valuesById[4] = "INVISIBLE"] = 4;
                            return values;
                        })();

                        proto.FriendRequestStatus = (function() {
                            const valuesById = {}, values = Object.create(valuesById);
                            values[valuesById[0] = "FRIEND_REQUEST_PENDING"] = 0;
                            values[valuesById[1] = "FRIEND_REQUEST_ACCEPTED"] = 1;
                            values[valuesById[2] = "FRIEND_REQUEST_REJECTED"] = 2;
                            values[valuesById[3] = "FRIEND_REQUEST_CANCELED"] = 3;
                            return values;
                        })();

                        proto.FriendRequestEventType = (function() {
                            const valuesById = {}, values = Object.create(valuesById);
                            values[valuesById[0] = "FRIEND_REQUEST_CREATED"] = 0;
                            values[valuesById[1] = "FRIEND_REQUEST_UPDATED"] = 1;
                            return values;
                        })();

                        proto.User = (function() {

                            function User(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            User.prototype.userId = "";
                            User.prototype.username = "";
                            User.prototype.avatarUrl = "";

                            User.create = function create(properties) {
                                return new User(properties);
                            };

                            User.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    writer.uint32(10).string(message.userId);
                                if (message.username != null && Object.hasOwnProperty.call(message, "username"))
                                    writer.uint32(18).string(message.username);
                                if (message.avatarUrl != null && Object.hasOwnProperty.call(message, "avatarUrl"))
                                    writer.uint32(26).string(message.avatarUrl);
                                return writer;
                            };

                            User.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            User.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.User();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.userId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.username = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.avatarUrl = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            User.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            User.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    if (!$util.isString(message.userId))
                                        return "userId: string expected";
                                if (message.username != null && Object.hasOwnProperty.call(message, "username"))
                                    if (!$util.isString(message.username))
                                        return "username: string expected";
                                if (message.avatarUrl != null && Object.hasOwnProperty.call(message, "avatarUrl"))
                                    if (!$util.isString(message.avatarUrl))
                                        return "avatarUrl: string expected";
                                return null;
                            };

                            User.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.User)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.User: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.User();
                                if (object.userId != null)
                                    message.userId = String(object.userId);
                                if (object.username != null)
                                    message.username = String(object.username);
                                if (object.avatarUrl != null)
                                    message.avatarUrl = String(object.avatarUrl);
                                return message;
                            };

                            User.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.userId = "";
                                    object.username = "";
                                    object.avatarUrl = "";
                                }
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    object.userId = message.userId;
                                if (message.username != null && Object.hasOwnProperty.call(message, "username"))
                                    object.username = message.username;
                                if (message.avatarUrl != null && Object.hasOwnProperty.call(message, "avatarUrl"))
                                    object.avatarUrl = message.avatarUrl;
                                return object;
                            };

                            User.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            User.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.User";
                            };

                            return User;
                        })();

                        proto.ImageContent = (function() {

                            function ImageContent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            ImageContent.prototype.imageUrl = "";
                            ImageContent.prototype.imageDescription = "";

                            ImageContent.create = function create(properties) {
                                return new ImageContent(properties);
                            };

                            ImageContent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.imageUrl != null && Object.hasOwnProperty.call(message, "imageUrl"))
                                    writer.uint32(10).string(message.imageUrl);
                                if (message.imageDescription != null && Object.hasOwnProperty.call(message, "imageDescription"))
                                    writer.uint32(18).string(message.imageDescription);
                                return writer;
                            };

                            ImageContent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            ImageContent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.ImageContent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.imageUrl = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.imageDescription = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            ImageContent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            ImageContent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.imageUrl != null && Object.hasOwnProperty.call(message, "imageUrl"))
                                    if (!$util.isString(message.imageUrl))
                                        return "imageUrl: string expected";
                                if (message.imageDescription != null && Object.hasOwnProperty.call(message, "imageDescription"))
                                    if (!$util.isString(message.imageDescription))
                                        return "imageDescription: string expected";
                                return null;
                            };

                            ImageContent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.ImageContent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.ImageContent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.ImageContent();
                                if (object.imageUrl != null)
                                    message.imageUrl = String(object.imageUrl);
                                if (object.imageDescription != null)
                                    message.imageDescription = String(object.imageDescription);
                                return message;
                            };

                            ImageContent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.imageUrl = "";
                                    object.imageDescription = "";
                                }
                                if (message.imageUrl != null && Object.hasOwnProperty.call(message, "imageUrl"))
                                    object.imageUrl = message.imageUrl;
                                if (message.imageDescription != null && Object.hasOwnProperty.call(message, "imageDescription"))
                                    object.imageDescription = message.imageDescription;
                                return object;
                            };

                            ImageContent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            ImageContent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.ImageContent";
                            };

                            return ImageContent;
                        })();

                        proto.TextContent = (function() {

                            function TextContent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            TextContent.prototype.text = "";

                            TextContent.create = function create(properties) {
                                return new TextContent(properties);
                            };

                            TextContent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.text != null && Object.hasOwnProperty.call(message, "text"))
                                    writer.uint32(10).string(message.text);
                                return writer;
                            };

                            TextContent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            TextContent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.TextContent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.text = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            TextContent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            TextContent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.text != null && Object.hasOwnProperty.call(message, "text"))
                                    if (!$util.isString(message.text))
                                        return "text: string expected";
                                return null;
                            };

                            TextContent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.TextContent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.TextContent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.TextContent();
                                if (object.text != null)
                                    message.text = String(object.text);
                                return message;
                            };

                            TextContent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults)
                                    object.text = "";
                                if (message.text != null && Object.hasOwnProperty.call(message, "text"))
                                    object.text = message.text;
                                return object;
                            };

                            TextContent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            TextContent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.TextContent";
                            };

                            return TextContent;
                        })();

                        proto.TextAndImageContent = (function() {

                            function TextAndImageContent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            TextAndImageContent.prototype.textContent = null;
                            TextAndImageContent.prototype.imageContent = null;

                            TextAndImageContent.create = function create(properties) {
                                return new TextAndImageContent(properties);
                            };

                            TextAndImageContent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.textContent != null && Object.hasOwnProperty.call(message, "textContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.TextContent.encode(message.textContent, writer.uint32(10).fork(), q + 1).ldelim();
                                if (message.imageContent != null && Object.hasOwnProperty.call(message, "imageContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.ImageContent.encode(message.imageContent, writer.uint32(18).fork(), q + 1).ldelim();
                                return writer;
                            };

                            TextAndImageContent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            TextAndImageContent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.textContent = $root.io.github.xiaotang.novartc.server.proto.TextContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 2: {
                                            message.imageContent = $root.io.github.xiaotang.novartc.server.proto.ImageContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            TextAndImageContent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            TextAndImageContent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.textContent != null && Object.hasOwnProperty.call(message, "textContent")) {
                                    let error = $root.io.github.xiaotang.novartc.server.proto.TextContent.verify(message.textContent, long + 1);
                                    if (error)
                                        return "textContent." + error;
                                }
                                if (message.imageContent != null && Object.hasOwnProperty.call(message, "imageContent")) {
                                    let error = $root.io.github.xiaotang.novartc.server.proto.ImageContent.verify(message.imageContent, long + 1);
                                    if (error)
                                        return "imageContent." + error;
                                }
                                return null;
                            };

                            TextAndImageContent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.TextAndImageContent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent();
                                if (object.textContent != null) {
                                    if (!$util.isObject(object.textContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.TextAndImageContent.textContent: object expected");
                                    message.textContent = $root.io.github.xiaotang.novartc.server.proto.TextContent.fromObject(object.textContent, long + 1);
                                }
                                if (object.imageContent != null) {
                                    if (!$util.isObject(object.imageContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.TextAndImageContent.imageContent: object expected");
                                    message.imageContent = $root.io.github.xiaotang.novartc.server.proto.ImageContent.fromObject(object.imageContent, long + 1);
                                }
                                return message;
                            };

                            TextAndImageContent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.textContent = null;
                                    object.imageContent = null;
                                }
                                if (message.textContent != null && Object.hasOwnProperty.call(message, "textContent"))
                                    object.textContent = $root.io.github.xiaotang.novartc.server.proto.TextContent.toObject(message.textContent, options, q + 1);
                                if (message.imageContent != null && Object.hasOwnProperty.call(message, "imageContent"))
                                    object.imageContent = $root.io.github.xiaotang.novartc.server.proto.ImageContent.toObject(message.imageContent, options, q + 1);
                                return object;
                            };

                            TextAndImageContent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            TextAndImageContent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.TextAndImageContent";
                            };

                            return TextAndImageContent;
                        })();

                        proto.FileContent = (function() {

                            function FileContent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            FileContent.prototype.fileUrl = "";
                            FileContent.prototype.fileName = "";
                            FileContent.prototype.fileSize = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
                            FileContent.prototype.contentType = "";

                            FileContent.create = function create(properties) {
                                return new FileContent(properties);
                            };

                            FileContent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.fileUrl != null && Object.hasOwnProperty.call(message, "fileUrl"))
                                    writer.uint32(10).string(message.fileUrl);
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    writer.uint32(18).string(message.fileName);
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    writer.uint32(24).int64(message.fileSize);
                                if (message.contentType != null && Object.hasOwnProperty.call(message, "contentType"))
                                    writer.uint32(34).string(message.contentType);
                                return writer;
                            };

                            FileContent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            FileContent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.FileContent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.fileUrl = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.fileName = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.fileSize = reader.int64();
                                            break;
                                        }
                                    case 4: {
                                            message.contentType = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            FileContent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            FileContent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.fileUrl != null && Object.hasOwnProperty.call(message, "fileUrl"))
                                    if (!$util.isString(message.fileUrl))
                                        return "fileUrl: string expected";
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    if (!$util.isString(message.fileName))
                                        return "fileName: string expected";
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    if (!$util.isInteger(message.fileSize) && !(message.fileSize && $util.isInteger(message.fileSize.low) && $util.isInteger(message.fileSize.high)))
                                        return "fileSize: integer|Long expected";
                                if (message.contentType != null && Object.hasOwnProperty.call(message, "contentType"))
                                    if (!$util.isString(message.contentType))
                                        return "contentType: string expected";
                                return null;
                            };

                            FileContent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.FileContent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.FileContent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.FileContent();
                                if (object.fileUrl != null)
                                    message.fileUrl = String(object.fileUrl);
                                if (object.fileName != null)
                                    message.fileName = String(object.fileName);
                                if (object.fileSize != null)
                                    if ($util.Long)
                                        message.fileSize = $util.Long.fromValue(object.fileSize, false);
                                    else if (typeof object.fileSize === "string")
                                        message.fileSize = parseInt(object.fileSize, 10);
                                    else if (typeof object.fileSize === "number")
                                        message.fileSize = object.fileSize;
                                    else if (typeof object.fileSize === "object")
                                        message.fileSize = new $util.LongBits(object.fileSize.low >>> 0, object.fileSize.high >>> 0).toNumber();
                                if (object.contentType != null)
                                    message.contentType = String(object.contentType);
                                return message;
                            };

                            FileContent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.fileUrl = "";
                                    object.fileName = "";
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.fileSize = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.fileSize = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                    object.contentType = "";
                                }
                                if (message.fileUrl != null && Object.hasOwnProperty.call(message, "fileUrl"))
                                    object.fileUrl = message.fileUrl;
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    object.fileName = message.fileName;
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.fileSize = typeof message.fileSize === "number" ? BigInt(message.fileSize) : $util.Long.fromBits(message.fileSize.low >>> 0, message.fileSize.high >>> 0, false).toBigInt();
                                    else if (typeof message.fileSize === "number")
                                        object.fileSize = options.longs === String ? String(message.fileSize) : message.fileSize;
                                    else
                                        object.fileSize = options.longs === String ? $util.Long.prototype.toString.call(message.fileSize) : options.longs === Number ? new $util.LongBits(message.fileSize.low >>> 0, message.fileSize.high >>> 0).toNumber() : message.fileSize;
                                if (message.contentType != null && Object.hasOwnProperty.call(message, "contentType"))
                                    object.contentType = message.contentType;
                                return object;
                            };

                            FileContent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            FileContent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.FileContent";
                            };

                            return FileContent;
                        })();

                        proto.VideoContent = (function() {

                            function VideoContent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            VideoContent.prototype.videoUrl = "";
                            VideoContent.prototype.fileName = "";
                            VideoContent.prototype.fileSize = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

                            VideoContent.create = function create(properties) {
                                return new VideoContent(properties);
                            };

                            VideoContent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.videoUrl != null && Object.hasOwnProperty.call(message, "videoUrl"))
                                    writer.uint32(10).string(message.videoUrl);
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    writer.uint32(18).string(message.fileName);
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    writer.uint32(24).int64(message.fileSize);
                                return writer;
                            };

                            VideoContent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            VideoContent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.VideoContent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.videoUrl = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.fileName = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.fileSize = reader.int64();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            VideoContent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            VideoContent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.videoUrl != null && Object.hasOwnProperty.call(message, "videoUrl"))
                                    if (!$util.isString(message.videoUrl))
                                        return "videoUrl: string expected";
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    if (!$util.isString(message.fileName))
                                        return "fileName: string expected";
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    if (!$util.isInteger(message.fileSize) && !(message.fileSize && $util.isInteger(message.fileSize.low) && $util.isInteger(message.fileSize.high)))
                                        return "fileSize: integer|Long expected";
                                return null;
                            };

                            VideoContent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.VideoContent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.VideoContent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.VideoContent();
                                if (object.videoUrl != null)
                                    message.videoUrl = String(object.videoUrl);
                                if (object.fileName != null)
                                    message.fileName = String(object.fileName);
                                if (object.fileSize != null)
                                    if ($util.Long)
                                        message.fileSize = $util.Long.fromValue(object.fileSize, false);
                                    else if (typeof object.fileSize === "string")
                                        message.fileSize = parseInt(object.fileSize, 10);
                                    else if (typeof object.fileSize === "number")
                                        message.fileSize = object.fileSize;
                                    else if (typeof object.fileSize === "object")
                                        message.fileSize = new $util.LongBits(object.fileSize.low >>> 0, object.fileSize.high >>> 0).toNumber();
                                return message;
                            };

                            VideoContent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.videoUrl = "";
                                    object.fileName = "";
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.fileSize = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.fileSize = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                }
                                if (message.videoUrl != null && Object.hasOwnProperty.call(message, "videoUrl"))
                                    object.videoUrl = message.videoUrl;
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    object.fileName = message.fileName;
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.fileSize = typeof message.fileSize === "number" ? BigInt(message.fileSize) : $util.Long.fromBits(message.fileSize.low >>> 0, message.fileSize.high >>> 0, false).toBigInt();
                                    else if (typeof message.fileSize === "number")
                                        object.fileSize = options.longs === String ? String(message.fileSize) : message.fileSize;
                                    else
                                        object.fileSize = options.longs === String ? $util.Long.prototype.toString.call(message.fileSize) : options.longs === Number ? new $util.LongBits(message.fileSize.low >>> 0, message.fileSize.high >>> 0).toNumber() : message.fileSize;
                                return object;
                            };

                            VideoContent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            VideoContent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.VideoContent";
                            };

                            return VideoContent;
                        })();

                        proto.AudioContent = (function() {

                            function AudioContent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            AudioContent.prototype.audioUrl = "";
                            AudioContent.prototype.fileName = "";
                            AudioContent.prototype.fileSize = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
                            AudioContent.prototype.durationSeconds = $util.Long ? $util.Long.fromBits(0,0,false) : 0;

                            AudioContent.create = function create(properties) {
                                return new AudioContent(properties);
                            };

                            AudioContent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.audioUrl != null && Object.hasOwnProperty.call(message, "audioUrl"))
                                    writer.uint32(10).string(message.audioUrl);
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    writer.uint32(18).string(message.fileName);
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    writer.uint32(24).int64(message.fileSize);
                                if (message.durationSeconds != null && Object.hasOwnProperty.call(message, "durationSeconds"))
                                    writer.uint32(32).int64(message.durationSeconds);
                                return writer;
                            };

                            AudioContent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            AudioContent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.AudioContent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.audioUrl = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.fileName = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.fileSize = reader.int64();
                                            break;
                                        }
                                    case 4: {
                                            message.durationSeconds = reader.int64();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            AudioContent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            AudioContent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.audioUrl != null && Object.hasOwnProperty.call(message, "audioUrl"))
                                    if (!$util.isString(message.audioUrl))
                                        return "audioUrl: string expected";
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    if (!$util.isString(message.fileName))
                                        return "fileName: string expected";
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    if (!$util.isInteger(message.fileSize) && !(message.fileSize && $util.isInteger(message.fileSize.low) && $util.isInteger(message.fileSize.high)))
                                        return "fileSize: integer|Long expected";
                                if (message.durationSeconds != null && Object.hasOwnProperty.call(message, "durationSeconds"))
                                    if (!$util.isInteger(message.durationSeconds) && !(message.durationSeconds && $util.isInteger(message.durationSeconds.low) && $util.isInteger(message.durationSeconds.high)))
                                        return "durationSeconds: integer|Long expected";
                                return null;
                            };

                            AudioContent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.AudioContent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.AudioContent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.AudioContent();
                                if (object.audioUrl != null)
                                    message.audioUrl = String(object.audioUrl);
                                if (object.fileName != null)
                                    message.fileName = String(object.fileName);
                                if (object.fileSize != null)
                                    if ($util.Long)
                                        message.fileSize = $util.Long.fromValue(object.fileSize, false);
                                    else if (typeof object.fileSize === "string")
                                        message.fileSize = parseInt(object.fileSize, 10);
                                    else if (typeof object.fileSize === "number")
                                        message.fileSize = object.fileSize;
                                    else if (typeof object.fileSize === "object")
                                        message.fileSize = new $util.LongBits(object.fileSize.low >>> 0, object.fileSize.high >>> 0).toNumber();
                                if (object.durationSeconds != null)
                                    if ($util.Long)
                                        message.durationSeconds = $util.Long.fromValue(object.durationSeconds, false);
                                    else if (typeof object.durationSeconds === "string")
                                        message.durationSeconds = parseInt(object.durationSeconds, 10);
                                    else if (typeof object.durationSeconds === "number")
                                        message.durationSeconds = object.durationSeconds;
                                    else if (typeof object.durationSeconds === "object")
                                        message.durationSeconds = new $util.LongBits(object.durationSeconds.low >>> 0, object.durationSeconds.high >>> 0).toNumber();
                                return message;
                            };

                            AudioContent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.audioUrl = "";
                                    object.fileName = "";
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.fileSize = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.fileSize = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.durationSeconds = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.durationSeconds = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                }
                                if (message.audioUrl != null && Object.hasOwnProperty.call(message, "audioUrl"))
                                    object.audioUrl = message.audioUrl;
                                if (message.fileName != null && Object.hasOwnProperty.call(message, "fileName"))
                                    object.fileName = message.fileName;
                                if (message.fileSize != null && Object.hasOwnProperty.call(message, "fileSize"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.fileSize = typeof message.fileSize === "number" ? BigInt(message.fileSize) : $util.Long.fromBits(message.fileSize.low >>> 0, message.fileSize.high >>> 0, false).toBigInt();
                                    else if (typeof message.fileSize === "number")
                                        object.fileSize = options.longs === String ? String(message.fileSize) : message.fileSize;
                                    else
                                        object.fileSize = options.longs === String ? $util.Long.prototype.toString.call(message.fileSize) : options.longs === Number ? new $util.LongBits(message.fileSize.low >>> 0, message.fileSize.high >>> 0).toNumber() : message.fileSize;
                                if (message.durationSeconds != null && Object.hasOwnProperty.call(message, "durationSeconds"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.durationSeconds = typeof message.durationSeconds === "number" ? BigInt(message.durationSeconds) : $util.Long.fromBits(message.durationSeconds.low >>> 0, message.durationSeconds.high >>> 0, false).toBigInt();
                                    else if (typeof message.durationSeconds === "number")
                                        object.durationSeconds = options.longs === String ? String(message.durationSeconds) : message.durationSeconds;
                                    else
                                        object.durationSeconds = options.longs === String ? $util.Long.prototype.toString.call(message.durationSeconds) : options.longs === Number ? new $util.LongBits(message.durationSeconds.low >>> 0, message.durationSeconds.high >>> 0).toNumber() : message.durationSeconds;
                                return object;
                            };

                            AudioContent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            AudioContent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.AudioContent";
                            };

                            return AudioContent;
                        })();

                        proto.RecallContent = (function() {

                            function RecallContent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            RecallContent.prototype.recallMessageId = "";
                            RecallContent.prototype.operatorId = "";

                            RecallContent.create = function create(properties) {
                                return new RecallContent(properties);
                            };

                            RecallContent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.recallMessageId != null && Object.hasOwnProperty.call(message, "recallMessageId"))
                                    writer.uint32(10).string(message.recallMessageId);
                                if (message.operatorId != null && Object.hasOwnProperty.call(message, "operatorId"))
                                    writer.uint32(18).string(message.operatorId);
                                return writer;
                            };

                            RecallContent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            RecallContent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.RecallContent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.recallMessageId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.operatorId = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            RecallContent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            RecallContent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.recallMessageId != null && Object.hasOwnProperty.call(message, "recallMessageId"))
                                    if (!$util.isString(message.recallMessageId))
                                        return "recallMessageId: string expected";
                                if (message.operatorId != null && Object.hasOwnProperty.call(message, "operatorId"))
                                    if (!$util.isString(message.operatorId))
                                        return "operatorId: string expected";
                                return null;
                            };

                            RecallContent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.RecallContent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.RecallContent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.RecallContent();
                                if (object.recallMessageId != null)
                                    message.recallMessageId = String(object.recallMessageId);
                                if (object.operatorId != null)
                                    message.operatorId = String(object.operatorId);
                                return message;
                            };

                            RecallContent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.recallMessageId = "";
                                    object.operatorId = "";
                                }
                                if (message.recallMessageId != null && Object.hasOwnProperty.call(message, "recallMessageId"))
                                    object.recallMessageId = message.recallMessageId;
                                if (message.operatorId != null && Object.hasOwnProperty.call(message, "operatorId"))
                                    object.operatorId = message.operatorId;
                                return object;
                            };

                            RecallContent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            RecallContent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.RecallContent";
                            };

                            return RecallContent;
                        })();

                        proto.DeliveryAck = (function() {

                            function DeliveryAck(properties) {
                                this.messageIds = [];
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            DeliveryAck.prototype.chatId = "";
                            DeliveryAck.prototype.messageIds = $util.emptyArray;

                            DeliveryAck.create = function create(properties) {
                                return new DeliveryAck(properties);
                            };

                            DeliveryAck.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    writer.uint32(10).string(message.chatId);
                                if (message.messageIds != null && message.messageIds.length)
                                    for (let i = 0; i < message.messageIds.length; ++i)
                                        writer.uint32(18).string(message.messageIds[i]);
                                return writer;
                            };

                            DeliveryAck.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            DeliveryAck.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.DeliveryAck();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.chatId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            if (!(message.messageIds && message.messageIds.length))
                                                message.messageIds = [];
                                            message.messageIds.push(reader.string());
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            DeliveryAck.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            DeliveryAck.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    if (!$util.isString(message.chatId))
                                        return "chatId: string expected";
                                if (message.messageIds != null && Object.hasOwnProperty.call(message, "messageIds")) {
                                    if (!Array.isArray(message.messageIds))
                                        return "messageIds: array expected";
                                    for (let i = 0; i < message.messageIds.length; ++i)
                                        if (!$util.isString(message.messageIds[i]))
                                            return "messageIds: string[] expected";
                                }
                                return null;
                            };

                            DeliveryAck.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.DeliveryAck)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.DeliveryAck: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.DeliveryAck();
                                if (object.chatId != null)
                                    message.chatId = String(object.chatId);
                                if (object.messageIds) {
                                    if (!Array.isArray(object.messageIds))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.DeliveryAck.messageIds: array expected");
                                    message.messageIds = [];
                                    for (let i = 0; i < object.messageIds.length; ++i)
                                        message.messageIds[i] = String(object.messageIds[i]);
                                }
                                return message;
                            };

                            DeliveryAck.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.arrays || options.defaults)
                                    object.messageIds = [];
                                if (options.defaults)
                                    object.chatId = "";
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    object.chatId = message.chatId;
                                if (message.messageIds && message.messageIds.length) {
                                    object.messageIds = [];
                                    for (let j = 0; j < message.messageIds.length; ++j)
                                        object.messageIds[j] = message.messageIds[j];
                                }
                                return object;
                            };

                            DeliveryAck.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            DeliveryAck.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.DeliveryAck";
                            };

                            return DeliveryAck;
                        })();

                        proto.SocialEvent = (function() {

                            function SocialEvent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            SocialEvent.prototype.eventId = "";
                            SocialEvent.prototype.kind = "";
                            SocialEvent.prototype.scope = "";
                            SocialEvent.prototype.version = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
                            SocialEvent.prototype.postId = "";

                            SocialEvent.create = function create(properties) {
                                return new SocialEvent(properties);
                            };

                            SocialEvent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.eventId != null && Object.hasOwnProperty.call(message, "eventId"))
                                    writer.uint32(10).string(message.eventId);
                                if (message.kind != null && Object.hasOwnProperty.call(message, "kind"))
                                    writer.uint32(18).string(message.kind);
                                if (message.scope != null && Object.hasOwnProperty.call(message, "scope"))
                                    writer.uint32(26).string(message.scope);
                                if (message.version != null && Object.hasOwnProperty.call(message, "version"))
                                    writer.uint32(32).int64(message.version);
                                if (message.postId != null && Object.hasOwnProperty.call(message, "postId"))
                                    writer.uint32(42).string(message.postId);
                                return writer;
                            };

                            SocialEvent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            SocialEvent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.SocialEvent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.eventId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.kind = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.scope = reader.string();
                                            break;
                                        }
                                    case 4: {
                                            message.version = reader.int64();
                                            break;
                                        }
                                    case 5: {
                                            message.postId = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            SocialEvent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            SocialEvent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.eventId != null && Object.hasOwnProperty.call(message, "eventId"))
                                    if (!$util.isString(message.eventId))
                                        return "eventId: string expected";
                                if (message.kind != null && Object.hasOwnProperty.call(message, "kind"))
                                    if (!$util.isString(message.kind))
                                        return "kind: string expected";
                                if (message.scope != null && Object.hasOwnProperty.call(message, "scope"))
                                    if (!$util.isString(message.scope))
                                        return "scope: string expected";
                                if (message.version != null && Object.hasOwnProperty.call(message, "version"))
                                    if (!$util.isInteger(message.version) && !(message.version && $util.isInteger(message.version.low) && $util.isInteger(message.version.high)))
                                        return "version: integer|Long expected";
                                if (message.postId != null && Object.hasOwnProperty.call(message, "postId"))
                                    if (!$util.isString(message.postId))
                                        return "postId: string expected";
                                return null;
                            };

                            SocialEvent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.SocialEvent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.SocialEvent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.SocialEvent();
                                if (object.eventId != null)
                                    message.eventId = String(object.eventId);
                                if (object.kind != null)
                                    message.kind = String(object.kind);
                                if (object.scope != null)
                                    message.scope = String(object.scope);
                                if (object.version != null)
                                    if ($util.Long)
                                        message.version = $util.Long.fromValue(object.version, false);
                                    else if (typeof object.version === "string")
                                        message.version = parseInt(object.version, 10);
                                    else if (typeof object.version === "number")
                                        message.version = object.version;
                                    else if (typeof object.version === "object")
                                        message.version = new $util.LongBits(object.version.low >>> 0, object.version.high >>> 0).toNumber();
                                if (object.postId != null)
                                    message.postId = String(object.postId);
                                return message;
                            };

                            SocialEvent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.eventId = "";
                                    object.kind = "";
                                    object.scope = "";
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.version = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.version = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                    object.postId = "";
                                }
                                if (message.eventId != null && Object.hasOwnProperty.call(message, "eventId"))
                                    object.eventId = message.eventId;
                                if (message.kind != null && Object.hasOwnProperty.call(message, "kind"))
                                    object.kind = message.kind;
                                if (message.scope != null && Object.hasOwnProperty.call(message, "scope"))
                                    object.scope = message.scope;
                                if (message.version != null && Object.hasOwnProperty.call(message, "version"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.version = typeof message.version === "number" ? BigInt(message.version) : $util.Long.fromBits(message.version.low >>> 0, message.version.high >>> 0, false).toBigInt();
                                    else if (typeof message.version === "number")
                                        object.version = options.longs === String ? String(message.version) : message.version;
                                    else
                                        object.version = options.longs === String ? $util.Long.prototype.toString.call(message.version) : options.longs === Number ? new $util.LongBits(message.version.low >>> 0, message.version.high >>> 0).toNumber() : message.version;
                                if (message.postId != null && Object.hasOwnProperty.call(message, "postId"))
                                    object.postId = message.postId;
                                return object;
                            };

                            SocialEvent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            SocialEvent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.SocialEvent";
                            };

                            return SocialEvent;
                        })();

                        proto.SocialSubscription = (function() {

                            function SocialSubscription(properties) {
                                this.postIds = [];
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            SocialSubscription.prototype.postIds = $util.emptyArray;

                            SocialSubscription.create = function create(properties) {
                                return new SocialSubscription(properties);
                            };

                            SocialSubscription.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.postIds != null && message.postIds.length)
                                    for (let i = 0; i < message.postIds.length; ++i)
                                        writer.uint32(10).string(message.postIds[i]);
                                return writer;
                            };

                            SocialSubscription.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            SocialSubscription.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.SocialSubscription();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            if (!(message.postIds && message.postIds.length))
                                                message.postIds = [];
                                            message.postIds.push(reader.string());
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            SocialSubscription.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            SocialSubscription.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.postIds != null && Object.hasOwnProperty.call(message, "postIds")) {
                                    if (!Array.isArray(message.postIds))
                                        return "postIds: array expected";
                                    for (let i = 0; i < message.postIds.length; ++i)
                                        if (!$util.isString(message.postIds[i]))
                                            return "postIds: string[] expected";
                                }
                                return null;
                            };

                            SocialSubscription.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.SocialSubscription)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.SocialSubscription: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.SocialSubscription();
                                if (object.postIds) {
                                    if (!Array.isArray(object.postIds))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.SocialSubscription.postIds: array expected");
                                    message.postIds = [];
                                    for (let i = 0; i < object.postIds.length; ++i)
                                        message.postIds[i] = String(object.postIds[i]);
                                }
                                return message;
                            };

                            SocialSubscription.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.arrays || options.defaults)
                                    object.postIds = [];
                                if (message.postIds && message.postIds.length) {
                                    object.postIds = [];
                                    for (let j = 0; j < message.postIds.length; ++j)
                                        object.postIds[j] = message.postIds[j];
                                }
                                return object;
                            };

                            SocialSubscription.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            SocialSubscription.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.SocialSubscription";
                            };

                            return SocialSubscription;
                        })();

                        proto.Presence = (function() {

                            function Presence(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            Presence.prototype.userId = "";
                            Presence.prototype.status = 0;
                            Presence.prototype.lastActiveAt = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
                            Presence.prototype.clientType = "";
                            Presence.prototype.deviceId = "";
                            Presence.prototype.isBroadcast = false;
                            Presence.prototype.message = "";

                            Presence.create = function create(properties) {
                                return new Presence(properties);
                            };

                            Presence.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    writer.uint32(10).string(message.userId);
                                if (message.status != null && Object.hasOwnProperty.call(message, "status"))
                                    writer.uint32(16).int32(message.status);
                                if (message.lastActiveAt != null && Object.hasOwnProperty.call(message, "lastActiveAt"))
                                    writer.uint32(24).int64(message.lastActiveAt);
                                if (message.clientType != null && Object.hasOwnProperty.call(message, "clientType"))
                                    writer.uint32(34).string(message.clientType);
                                if (message.deviceId != null && Object.hasOwnProperty.call(message, "deviceId"))
                                    writer.uint32(42).string(message.deviceId);
                                if (message.isBroadcast != null && Object.hasOwnProperty.call(message, "isBroadcast"))
                                    writer.uint32(48).bool(message.isBroadcast);
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    writer.uint32(58).string(message.message);
                                return writer;
                            };

                            Presence.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            Presence.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.Presence();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.userId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.status = reader.int32();
                                            break;
                                        }
                                    case 3: {
                                            message.lastActiveAt = reader.int64();
                                            break;
                                        }
                                    case 4: {
                                            message.clientType = reader.string();
                                            break;
                                        }
                                    case 5: {
                                            message.deviceId = reader.string();
                                            break;
                                        }
                                    case 6: {
                                            message.isBroadcast = reader.bool();
                                            break;
                                        }
                                    case 7: {
                                            message.message = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            Presence.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            Presence.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    if (!$util.isString(message.userId))
                                        return "userId: string expected";
                                if (message.status != null && Object.hasOwnProperty.call(message, "status"))
                                    switch (message.status) {
                                    default:
                                        return "status: enum value expected";
                                    case 0:
                                    case 1:
                                    case 2:
                                    case 3:
                                    case 4:
                                        break;
                                    }
                                if (message.lastActiveAt != null && Object.hasOwnProperty.call(message, "lastActiveAt"))
                                    if (!$util.isInteger(message.lastActiveAt) && !(message.lastActiveAt && $util.isInteger(message.lastActiveAt.low) && $util.isInteger(message.lastActiveAt.high)))
                                        return "lastActiveAt: integer|Long expected";
                                if (message.clientType != null && Object.hasOwnProperty.call(message, "clientType"))
                                    if (!$util.isString(message.clientType))
                                        return "clientType: string expected";
                                if (message.deviceId != null && Object.hasOwnProperty.call(message, "deviceId"))
                                    if (!$util.isString(message.deviceId))
                                        return "deviceId: string expected";
                                if (message.isBroadcast != null && Object.hasOwnProperty.call(message, "isBroadcast"))
                                    if (typeof message.isBroadcast !== "boolean")
                                        return "isBroadcast: boolean expected";
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    if (!$util.isString(message.message))
                                        return "message: string expected";
                                return null;
                            };

                            Presence.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.Presence)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.Presence: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.Presence();
                                if (object.userId != null)
                                    message.userId = String(object.userId);
                                switch (object.status) {
                                default:
                                    if (typeof object.status === "number") {
                                        message.status = object.status;
                                        break;
                                    }
                                    break;
                                case "ONLINE":
                                case 0:
                                    message.status = 0;
                                    break;
                                case "OFFLINE":
                                case 1:
                                    message.status = 1;
                                    break;
                                case "BUSY":
                                case 2:
                                    message.status = 2;
                                    break;
                                case "AWAY":
                                case 3:
                                    message.status = 3;
                                    break;
                                case "INVISIBLE":
                                case 4:
                                    message.status = 4;
                                    break;
                                }
                                if (object.lastActiveAt != null)
                                    if ($util.Long)
                                        message.lastActiveAt = $util.Long.fromValue(object.lastActiveAt, false);
                                    else if (typeof object.lastActiveAt === "string")
                                        message.lastActiveAt = parseInt(object.lastActiveAt, 10);
                                    else if (typeof object.lastActiveAt === "number")
                                        message.lastActiveAt = object.lastActiveAt;
                                    else if (typeof object.lastActiveAt === "object")
                                        message.lastActiveAt = new $util.LongBits(object.lastActiveAt.low >>> 0, object.lastActiveAt.high >>> 0).toNumber();
                                if (object.clientType != null)
                                    message.clientType = String(object.clientType);
                                if (object.deviceId != null)
                                    message.deviceId = String(object.deviceId);
                                if (object.isBroadcast != null)
                                    message.isBroadcast = Boolean(object.isBroadcast);
                                if (object.message != null)
                                    message.message = String(object.message);
                                return message;
                            };

                            Presence.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.userId = "";
                                    object.status = options.enums === String ? "ONLINE" : 0;
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.lastActiveAt = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.lastActiveAt = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                    object.clientType = "";
                                    object.deviceId = "";
                                    object.isBroadcast = false;
                                    object.message = "";
                                }
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    object.userId = message.userId;
                                if (message.status != null && Object.hasOwnProperty.call(message, "status"))
                                    object.status = options.enums === String ? $root.io.github.xiaotang.novartc.server.proto.PresenceStatus[message.status] === undefined ? message.status : $root.io.github.xiaotang.novartc.server.proto.PresenceStatus[message.status] : message.status;
                                if (message.lastActiveAt != null && Object.hasOwnProperty.call(message, "lastActiveAt"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.lastActiveAt = typeof message.lastActiveAt === "number" ? BigInt(message.lastActiveAt) : $util.Long.fromBits(message.lastActiveAt.low >>> 0, message.lastActiveAt.high >>> 0, false).toBigInt();
                                    else if (typeof message.lastActiveAt === "number")
                                        object.lastActiveAt = options.longs === String ? String(message.lastActiveAt) : message.lastActiveAt;
                                    else
                                        object.lastActiveAt = options.longs === String ? $util.Long.prototype.toString.call(message.lastActiveAt) : options.longs === Number ? new $util.LongBits(message.lastActiveAt.low >>> 0, message.lastActiveAt.high >>> 0).toNumber() : message.lastActiveAt;
                                if (message.clientType != null && Object.hasOwnProperty.call(message, "clientType"))
                                    object.clientType = message.clientType;
                                if (message.deviceId != null && Object.hasOwnProperty.call(message, "deviceId"))
                                    object.deviceId = message.deviceId;
                                if (message.isBroadcast != null && Object.hasOwnProperty.call(message, "isBroadcast"))
                                    object.isBroadcast = message.isBroadcast;
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    object.message = message.message;
                                return object;
                            };

                            Presence.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            Presence.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.Presence";
                            };

                            return Presence;
                        })();

                        proto.FriendRequestEvent = (function() {

                            function FriendRequestEvent(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            FriendRequestEvent.prototype.requestId = "";
                            FriendRequestEvent.prototype.requesterId = "";
                            FriendRequestEvent.prototype.receiverId = "";
                            FriendRequestEvent.prototype.status = 0;
                            FriendRequestEvent.prototype.requestMsg = "";
                            FriendRequestEvent.prototype.createdAt = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
                            FriendRequestEvent.prototype.handledAt = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
                            FriendRequestEvent.prototype.handlerId = "";
                            FriendRequestEvent.prototype.eventType = 0;
                            FriendRequestEvent.prototype.unread = false;

                            FriendRequestEvent.create = function create(properties) {
                                return new FriendRequestEvent(properties);
                            };

                            FriendRequestEvent.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.requestId != null && Object.hasOwnProperty.call(message, "requestId"))
                                    writer.uint32(10).string(message.requestId);
                                if (message.requesterId != null && Object.hasOwnProperty.call(message, "requesterId"))
                                    writer.uint32(18).string(message.requesterId);
                                if (message.receiverId != null && Object.hasOwnProperty.call(message, "receiverId"))
                                    writer.uint32(26).string(message.receiverId);
                                if (message.status != null && Object.hasOwnProperty.call(message, "status"))
                                    writer.uint32(32).int32(message.status);
                                if (message.requestMsg != null && Object.hasOwnProperty.call(message, "requestMsg"))
                                    writer.uint32(42).string(message.requestMsg);
                                if (message.createdAt != null && Object.hasOwnProperty.call(message, "createdAt"))
                                    writer.uint32(48).int64(message.createdAt);
                                if (message.handledAt != null && Object.hasOwnProperty.call(message, "handledAt"))
                                    writer.uint32(56).int64(message.handledAt);
                                if (message.handlerId != null && Object.hasOwnProperty.call(message, "handlerId"))
                                    writer.uint32(66).string(message.handlerId);
                                if (message.eventType != null && Object.hasOwnProperty.call(message, "eventType"))
                                    writer.uint32(72).int32(message.eventType);
                                if (message.unread != null && Object.hasOwnProperty.call(message, "unread"))
                                    writer.uint32(80).bool(message.unread);
                                return writer;
                            };

                            FriendRequestEvent.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            FriendRequestEvent.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.requestId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.requesterId = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.receiverId = reader.string();
                                            break;
                                        }
                                    case 4: {
                                            message.status = reader.int32();
                                            break;
                                        }
                                    case 5: {
                                            message.requestMsg = reader.string();
                                            break;
                                        }
                                    case 6: {
                                            message.createdAt = reader.int64();
                                            break;
                                        }
                                    case 7: {
                                            message.handledAt = reader.int64();
                                            break;
                                        }
                                    case 8: {
                                            message.handlerId = reader.string();
                                            break;
                                        }
                                    case 9: {
                                            message.eventType = reader.int32();
                                            break;
                                        }
                                    case 10: {
                                            message.unread = reader.bool();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            FriendRequestEvent.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            FriendRequestEvent.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.requestId != null && Object.hasOwnProperty.call(message, "requestId"))
                                    if (!$util.isString(message.requestId))
                                        return "requestId: string expected";
                                if (message.requesterId != null && Object.hasOwnProperty.call(message, "requesterId"))
                                    if (!$util.isString(message.requesterId))
                                        return "requesterId: string expected";
                                if (message.receiverId != null && Object.hasOwnProperty.call(message, "receiverId"))
                                    if (!$util.isString(message.receiverId))
                                        return "receiverId: string expected";
                                if (message.status != null && Object.hasOwnProperty.call(message, "status"))
                                    switch (message.status) {
                                    default:
                                        return "status: enum value expected";
                                    case 0:
                                    case 1:
                                    case 2:
                                    case 3:
                                        break;
                                    }
                                if (message.requestMsg != null && Object.hasOwnProperty.call(message, "requestMsg"))
                                    if (!$util.isString(message.requestMsg))
                                        return "requestMsg: string expected";
                                if (message.createdAt != null && Object.hasOwnProperty.call(message, "createdAt"))
                                    if (!$util.isInteger(message.createdAt) && !(message.createdAt && $util.isInteger(message.createdAt.low) && $util.isInteger(message.createdAt.high)))
                                        return "createdAt: integer|Long expected";
                                if (message.handledAt != null && Object.hasOwnProperty.call(message, "handledAt"))
                                    if (!$util.isInteger(message.handledAt) && !(message.handledAt && $util.isInteger(message.handledAt.low) && $util.isInteger(message.handledAt.high)))
                                        return "handledAt: integer|Long expected";
                                if (message.handlerId != null && Object.hasOwnProperty.call(message, "handlerId"))
                                    if (!$util.isString(message.handlerId))
                                        return "handlerId: string expected";
                                if (message.eventType != null && Object.hasOwnProperty.call(message, "eventType"))
                                    switch (message.eventType) {
                                    default:
                                        return "eventType: enum value expected";
                                    case 0:
                                    case 1:
                                        break;
                                    }
                                if (message.unread != null && Object.hasOwnProperty.call(message, "unread"))
                                    if (typeof message.unread !== "boolean")
                                        return "unread: boolean expected";
                                return null;
                            };

                            FriendRequestEvent.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.FriendRequestEvent: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent();
                                if (object.requestId != null)
                                    message.requestId = String(object.requestId);
                                if (object.requesterId != null)
                                    message.requesterId = String(object.requesterId);
                                if (object.receiverId != null)
                                    message.receiverId = String(object.receiverId);
                                switch (object.status) {
                                default:
                                    if (typeof object.status === "number") {
                                        message.status = object.status;
                                        break;
                                    }
                                    break;
                                case "FRIEND_REQUEST_PENDING":
                                case 0:
                                    message.status = 0;
                                    break;
                                case "FRIEND_REQUEST_ACCEPTED":
                                case 1:
                                    message.status = 1;
                                    break;
                                case "FRIEND_REQUEST_REJECTED":
                                case 2:
                                    message.status = 2;
                                    break;
                                case "FRIEND_REQUEST_CANCELED":
                                case 3:
                                    message.status = 3;
                                    break;
                                }
                                if (object.requestMsg != null)
                                    message.requestMsg = String(object.requestMsg);
                                if (object.createdAt != null)
                                    if ($util.Long)
                                        message.createdAt = $util.Long.fromValue(object.createdAt, false);
                                    else if (typeof object.createdAt === "string")
                                        message.createdAt = parseInt(object.createdAt, 10);
                                    else if (typeof object.createdAt === "number")
                                        message.createdAt = object.createdAt;
                                    else if (typeof object.createdAt === "object")
                                        message.createdAt = new $util.LongBits(object.createdAt.low >>> 0, object.createdAt.high >>> 0).toNumber();
                                if (object.handledAt != null)
                                    if ($util.Long)
                                        message.handledAt = $util.Long.fromValue(object.handledAt, false);
                                    else if (typeof object.handledAt === "string")
                                        message.handledAt = parseInt(object.handledAt, 10);
                                    else if (typeof object.handledAt === "number")
                                        message.handledAt = object.handledAt;
                                    else if (typeof object.handledAt === "object")
                                        message.handledAt = new $util.LongBits(object.handledAt.low >>> 0, object.handledAt.high >>> 0).toNumber();
                                if (object.handlerId != null)
                                    message.handlerId = String(object.handlerId);
                                switch (object.eventType) {
                                default:
                                    if (typeof object.eventType === "number") {
                                        message.eventType = object.eventType;
                                        break;
                                    }
                                    break;
                                case "FRIEND_REQUEST_CREATED":
                                case 0:
                                    message.eventType = 0;
                                    break;
                                case "FRIEND_REQUEST_UPDATED":
                                case 1:
                                    message.eventType = 1;
                                    break;
                                }
                                if (object.unread != null)
                                    message.unread = Boolean(object.unread);
                                return message;
                            };

                            FriendRequestEvent.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.requestId = "";
                                    object.requesterId = "";
                                    object.receiverId = "";
                                    object.status = options.enums === String ? "FRIEND_REQUEST_PENDING" : 0;
                                    object.requestMsg = "";
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.createdAt = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.createdAt = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.handledAt = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.handledAt = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                    object.handlerId = "";
                                    object.eventType = options.enums === String ? "FRIEND_REQUEST_CREATED" : 0;
                                    object.unread = false;
                                }
                                if (message.requestId != null && Object.hasOwnProperty.call(message, "requestId"))
                                    object.requestId = message.requestId;
                                if (message.requesterId != null && Object.hasOwnProperty.call(message, "requesterId"))
                                    object.requesterId = message.requesterId;
                                if (message.receiverId != null && Object.hasOwnProperty.call(message, "receiverId"))
                                    object.receiverId = message.receiverId;
                                if (message.status != null && Object.hasOwnProperty.call(message, "status"))
                                    object.status = options.enums === String ? $root.io.github.xiaotang.novartc.server.proto.FriendRequestStatus[message.status] === undefined ? message.status : $root.io.github.xiaotang.novartc.server.proto.FriendRequestStatus[message.status] : message.status;
                                if (message.requestMsg != null && Object.hasOwnProperty.call(message, "requestMsg"))
                                    object.requestMsg = message.requestMsg;
                                if (message.createdAt != null && Object.hasOwnProperty.call(message, "createdAt"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.createdAt = typeof message.createdAt === "number" ? BigInt(message.createdAt) : $util.Long.fromBits(message.createdAt.low >>> 0, message.createdAt.high >>> 0, false).toBigInt();
                                    else if (typeof message.createdAt === "number")
                                        object.createdAt = options.longs === String ? String(message.createdAt) : message.createdAt;
                                    else
                                        object.createdAt = options.longs === String ? $util.Long.prototype.toString.call(message.createdAt) : options.longs === Number ? new $util.LongBits(message.createdAt.low >>> 0, message.createdAt.high >>> 0).toNumber() : message.createdAt;
                                if (message.handledAt != null && Object.hasOwnProperty.call(message, "handledAt"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.handledAt = typeof message.handledAt === "number" ? BigInt(message.handledAt) : $util.Long.fromBits(message.handledAt.low >>> 0, message.handledAt.high >>> 0, false).toBigInt();
                                    else if (typeof message.handledAt === "number")
                                        object.handledAt = options.longs === String ? String(message.handledAt) : message.handledAt;
                                    else
                                        object.handledAt = options.longs === String ? $util.Long.prototype.toString.call(message.handledAt) : options.longs === Number ? new $util.LongBits(message.handledAt.low >>> 0, message.handledAt.high >>> 0).toNumber() : message.handledAt;
                                if (message.handlerId != null && Object.hasOwnProperty.call(message, "handlerId"))
                                    object.handlerId = message.handlerId;
                                if (message.eventType != null && Object.hasOwnProperty.call(message, "eventType"))
                                    object.eventType = options.enums === String ? $root.io.github.xiaotang.novartc.server.proto.FriendRequestEventType[message.eventType] === undefined ? message.eventType : $root.io.github.xiaotang.novartc.server.proto.FriendRequestEventType[message.eventType] : message.eventType;
                                if (message.unread != null && Object.hasOwnProperty.call(message, "unread"))
                                    object.unread = message.unread;
                                return object;
                            };

                            FriendRequestEvent.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            FriendRequestEvent.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.FriendRequestEvent";
                            };

                            return FriendRequestEvent;
                        })();

                        proto.MentionSpan = (function() {

                            function MentionSpan(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            MentionSpan.prototype.start = 0;
                            MentionSpan.prototype.length = 0;
                            MentionSpan.prototype.userId = "";
                            MentionSpan.prototype.all = false;

                            MentionSpan.create = function create(properties) {
                                return new MentionSpan(properties);
                            };

                            MentionSpan.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.start != null && Object.hasOwnProperty.call(message, "start"))
                                    writer.uint32(8).int32(message.start);
                                if (message.length != null && Object.hasOwnProperty.call(message, "length"))
                                    writer.uint32(16).int32(message.length);
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    writer.uint32(26).string(message.userId);
                                if (message.all != null && Object.hasOwnProperty.call(message, "all"))
                                    writer.uint32(32).bool(message.all);
                                return writer;
                            };

                            MentionSpan.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            MentionSpan.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.MentionSpan();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.start = reader.int32();
                                            break;
                                        }
                                    case 2: {
                                            message.length = reader.int32();
                                            break;
                                        }
                                    case 3: {
                                            message.userId = reader.string();
                                            break;
                                        }
                                    case 4: {
                                            message.all = reader.bool();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            MentionSpan.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            MentionSpan.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.start != null && Object.hasOwnProperty.call(message, "start"))
                                    if (!$util.isInteger(message.start))
                                        return "start: integer expected";
                                if (message.length != null && Object.hasOwnProperty.call(message, "length"))
                                    if (!$util.isInteger(message.length))
                                        return "length: integer expected";
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    if (!$util.isString(message.userId))
                                        return "userId: string expected";
                                if (message.all != null && Object.hasOwnProperty.call(message, "all"))
                                    if (typeof message.all !== "boolean")
                                        return "all: boolean expected";
                                return null;
                            };

                            MentionSpan.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.MentionSpan)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.MentionSpan: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.MentionSpan();
                                if (object.start != null)
                                    message.start = object.start | 0;
                                if (object.length != null)
                                    message.length = object.length | 0;
                                if (object.userId != null)
                                    message.userId = String(object.userId);
                                if (object.all != null)
                                    message.all = Boolean(object.all);
                                return message;
                            };

                            MentionSpan.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.start = 0;
                                    object.length = 0;
                                    object.userId = "";
                                    object.all = false;
                                }
                                if (message.start != null && Object.hasOwnProperty.call(message, "start"))
                                    object.start = message.start;
                                if (message.length != null && Object.hasOwnProperty.call(message, "length"))
                                    object.length = message.length;
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    object.userId = message.userId;
                                if (message.all != null && Object.hasOwnProperty.call(message, "all"))
                                    object.all = message.all;
                                return object;
                            };

                            MentionSpan.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            MentionSpan.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.MentionSpan";
                            };

                            return MentionSpan;
                        })();

                        proto.MsgBody = (function() {

                            function MsgBody(properties) {
                                this.mentionUserIds = [];
                                this.mentionSpans = [];
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            MsgBody.prototype.messageId = "";
                            MsgBody.prototype.messageType = 0;
                            MsgBody.prototype.sender = null;
                            MsgBody.prototype.timestamp = $util.Long ? $util.Long.fromBits(0,0,false) : 0;
                            MsgBody.prototype.isGroup = false;
                            MsgBody.prototype.singleChatInfo = null;
                            MsgBody.prototype.groupChatInfo = null;
                            MsgBody.prototype.clientMessageId = "";
                            MsgBody.prototype.replyMessageId = "";
                            MsgBody.prototype.forwardMessageId = "";
                            MsgBody.prototype.mentionUserIds = $util.emptyArray;
                            MsgBody.prototype.mentionAll = false;
                            MsgBody.prototype.mentionSpans = $util.emptyArray;
                            MsgBody.prototype.textContent = null;
                            MsgBody.prototype.imageContent = null;
                            MsgBody.prototype.textAndImageContent = null;
                            MsgBody.prototype.pongPing = null;
                            MsgBody.prototype.pongResponse = null;
                            MsgBody.prototype.authMessage = null;
                            MsgBody.prototype.presenceMessage = null;
                            MsgBody.prototype.friendRequestEvent = null;
                            MsgBody.prototype.fileContent = null;
                            MsgBody.prototype.videoContent = null;
                            MsgBody.prototype.audioContent = null;
                            MsgBody.prototype.recallContent = null;
                            MsgBody.prototype.deliveryAck = null;
                            MsgBody.prototype.socialEvent = null;
                            MsgBody.prototype.socialSubscription = null;

                            let $oneOfFields;

                            Object.defineProperty(MsgBody.prototype, "content", {
                                get: $util.oneOfGetter($oneOfFields = ["textContent", "imageContent", "textAndImageContent", "pongPing", "pongResponse", "authMessage", "presenceMessage", "friendRequestEvent", "fileContent", "videoContent", "audioContent", "recallContent", "deliveryAck", "socialEvent", "socialSubscription"]),
                                set: $util.oneOfSetter($oneOfFields)
                            });

                            MsgBody.create = function create(properties) {
                                return new MsgBody(properties);
                            };

                            MsgBody.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.messageId != null && Object.hasOwnProperty.call(message, "messageId"))
                                    writer.uint32(10).string(message.messageId);
                                if (message.messageType != null && Object.hasOwnProperty.call(message, "messageType"))
                                    writer.uint32(16).int32(message.messageType);
                                if (message.sender != null && Object.hasOwnProperty.call(message, "sender"))
                                    $root.io.github.xiaotang.novartc.server.proto.User.encode(message.sender, writer.uint32(26).fork(), q + 1).ldelim();
                                if (message.timestamp != null && Object.hasOwnProperty.call(message, "timestamp"))
                                    writer.uint32(32).int64(message.timestamp);
                                if (message.isGroup != null && Object.hasOwnProperty.call(message, "isGroup"))
                                    writer.uint32(40).bool(message.isGroup);
                                if (message.singleChatInfo != null && Object.hasOwnProperty.call(message, "singleChatInfo"))
                                    $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo.encode(message.singleChatInfo, writer.uint32(50).fork(), q + 1).ldelim();
                                if (message.groupChatInfo != null && Object.hasOwnProperty.call(message, "groupChatInfo"))
                                    $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo.encode(message.groupChatInfo, writer.uint32(58).fork(), q + 1).ldelim();
                                if (message.textContent != null && Object.hasOwnProperty.call(message, "textContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.TextContent.encode(message.textContent, writer.uint32(66).fork(), q + 1).ldelim();
                                if (message.imageContent != null && Object.hasOwnProperty.call(message, "imageContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.ImageContent.encode(message.imageContent, writer.uint32(74).fork(), q + 1).ldelim();
                                if (message.textAndImageContent != null && Object.hasOwnProperty.call(message, "textAndImageContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent.encode(message.textAndImageContent, writer.uint32(82).fork(), q + 1).ldelim();
                                if (message.pongPing != null && Object.hasOwnProperty.call(message, "pongPing"))
                                    $root.io.github.xiaotang.novartc.server.proto.Ping.encode(message.pongPing, writer.uint32(90).fork(), q + 1).ldelim();
                                if (message.pongResponse != null && Object.hasOwnProperty.call(message, "pongResponse"))
                                    $root.io.github.xiaotang.novartc.server.proto.Pong.encode(message.pongResponse, writer.uint32(98).fork(), q + 1).ldelim();
                                if (message.authMessage != null && Object.hasOwnProperty.call(message, "authMessage"))
                                    $root.io.github.xiaotang.novartc.server.proto.Auth.encode(message.authMessage, writer.uint32(106).fork(), q + 1).ldelim();
                                if (message.presenceMessage != null && Object.hasOwnProperty.call(message, "presenceMessage"))
                                    $root.io.github.xiaotang.novartc.server.proto.Presence.encode(message.presenceMessage, writer.uint32(114).fork(), q + 1).ldelim();
                                if (message.friendRequestEvent != null && Object.hasOwnProperty.call(message, "friendRequestEvent"))
                                    $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent.encode(message.friendRequestEvent, writer.uint32(122).fork(), q + 1).ldelim();
                                if (message.fileContent != null && Object.hasOwnProperty.call(message, "fileContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.FileContent.encode(message.fileContent, writer.uint32(130).fork(), q + 1).ldelim();
                                if (message.videoContent != null && Object.hasOwnProperty.call(message, "videoContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.VideoContent.encode(message.videoContent, writer.uint32(138).fork(), q + 1).ldelim();
                                if (message.audioContent != null && Object.hasOwnProperty.call(message, "audioContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.AudioContent.encode(message.audioContent, writer.uint32(146).fork(), q + 1).ldelim();
                                if (message.recallContent != null && Object.hasOwnProperty.call(message, "recallContent"))
                                    $root.io.github.xiaotang.novartc.server.proto.RecallContent.encode(message.recallContent, writer.uint32(154).fork(), q + 1).ldelim();
                                if (message.clientMessageId != null && Object.hasOwnProperty.call(message, "clientMessageId"))
                                    writer.uint32(162).string(message.clientMessageId);
                                if (message.replyMessageId != null && Object.hasOwnProperty.call(message, "replyMessageId"))
                                    writer.uint32(170).string(message.replyMessageId);
                                if (message.forwardMessageId != null && Object.hasOwnProperty.call(message, "forwardMessageId"))
                                    writer.uint32(178).string(message.forwardMessageId);
                                if (message.mentionUserIds != null && message.mentionUserIds.length)
                                    for (let i = 0; i < message.mentionUserIds.length; ++i)
                                        writer.uint32(186).string(message.mentionUserIds[i]);
                                if (message.mentionAll != null && Object.hasOwnProperty.call(message, "mentionAll"))
                                    writer.uint32(192).bool(message.mentionAll);
                                if (message.mentionSpans != null && message.mentionSpans.length)
                                    for (let i = 0; i < message.mentionSpans.length; ++i)
                                        $root.io.github.xiaotang.novartc.server.proto.MentionSpan.encode(message.mentionSpans[i], writer.uint32(202).fork(), q + 1).ldelim();
                                if (message.deliveryAck != null && Object.hasOwnProperty.call(message, "deliveryAck"))
                                    $root.io.github.xiaotang.novartc.server.proto.DeliveryAck.encode(message.deliveryAck, writer.uint32(210).fork(), q + 1).ldelim();
                                if (message.socialEvent != null && Object.hasOwnProperty.call(message, "socialEvent"))
                                    $root.io.github.xiaotang.novartc.server.proto.SocialEvent.encode(message.socialEvent, writer.uint32(218).fork(), q + 1).ldelim();
                                if (message.socialSubscription != null && Object.hasOwnProperty.call(message, "socialSubscription"))
                                    $root.io.github.xiaotang.novartc.server.proto.SocialSubscription.encode(message.socialSubscription, writer.uint32(226).fork(), q + 1).ldelim();
                                return writer;
                            };

                            MsgBody.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            MsgBody.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.MsgBody();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.messageId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.messageType = reader.int32();
                                            break;
                                        }
                                    case 3: {
                                            message.sender = $root.io.github.xiaotang.novartc.server.proto.User.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 4: {
                                            message.timestamp = reader.int64();
                                            break;
                                        }
                                    case 5: {
                                            message.isGroup = reader.bool();
                                            break;
                                        }
                                    case 6: {
                                            message.singleChatInfo = $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 7: {
                                            message.groupChatInfo = $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 20: {
                                            message.clientMessageId = reader.string();
                                            break;
                                        }
                                    case 21: {
                                            message.replyMessageId = reader.string();
                                            break;
                                        }
                                    case 22: {
                                            message.forwardMessageId = reader.string();
                                            break;
                                        }
                                    case 23: {
                                            if (!(message.mentionUserIds && message.mentionUserIds.length))
                                                message.mentionUserIds = [];
                                            message.mentionUserIds.push(reader.string());
                                            break;
                                        }
                                    case 24: {
                                            message.mentionAll = reader.bool();
                                            break;
                                        }
                                    case 25: {
                                            if (!(message.mentionSpans && message.mentionSpans.length))
                                                message.mentionSpans = [];
                                            message.mentionSpans.push($root.io.github.xiaotang.novartc.server.proto.MentionSpan.decode(reader, reader.uint32(), undefined, long + 1));
                                            break;
                                        }
                                    case 8: {
                                            message.textContent = $root.io.github.xiaotang.novartc.server.proto.TextContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 9: {
                                            message.imageContent = $root.io.github.xiaotang.novartc.server.proto.ImageContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 10: {
                                            message.textAndImageContent = $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 11: {
                                            message.pongPing = $root.io.github.xiaotang.novartc.server.proto.Ping.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 12: {
                                            message.pongResponse = $root.io.github.xiaotang.novartc.server.proto.Pong.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 13: {
                                            message.authMessage = $root.io.github.xiaotang.novartc.server.proto.Auth.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 14: {
                                            message.presenceMessage = $root.io.github.xiaotang.novartc.server.proto.Presence.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 15: {
                                            message.friendRequestEvent = $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 16: {
                                            message.fileContent = $root.io.github.xiaotang.novartc.server.proto.FileContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 17: {
                                            message.videoContent = $root.io.github.xiaotang.novartc.server.proto.VideoContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 18: {
                                            message.audioContent = $root.io.github.xiaotang.novartc.server.proto.AudioContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 19: {
                                            message.recallContent = $root.io.github.xiaotang.novartc.server.proto.RecallContent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 26: {
                                            message.deliveryAck = $root.io.github.xiaotang.novartc.server.proto.DeliveryAck.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 27: {
                                            message.socialEvent = $root.io.github.xiaotang.novartc.server.proto.SocialEvent.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    case 28: {
                                            message.socialSubscription = $root.io.github.xiaotang.novartc.server.proto.SocialSubscription.decode(reader, reader.uint32(), undefined, long + 1);
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            MsgBody.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            MsgBody.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                let properties = {};
                                if (message.messageId != null && Object.hasOwnProperty.call(message, "messageId"))
                                    if (!$util.isString(message.messageId))
                                        return "messageId: string expected";
                                if (message.messageType != null && Object.hasOwnProperty.call(message, "messageType"))
                                    switch (message.messageType) {
                                    default:
                                        return "messageType: enum value expected";
                                    case 0:
                                    case 1:
                                    case 2:
                                    case 3:
                                    case 4:
                                    case 5:
                                    case 6:
                                    case 7:
                                    case 8:
                                    case 9:
                                    case 10:
                                    case 11:
                                    case 12:
                                    case 13:
                                    case 14:
                                    case 15:
                                        break;
                                    }
                                if (message.sender != null && Object.hasOwnProperty.call(message, "sender")) {
                                    let error = $root.io.github.xiaotang.novartc.server.proto.User.verify(message.sender, long + 1);
                                    if (error)
                                        return "sender." + error;
                                }
                                if (message.timestamp != null && Object.hasOwnProperty.call(message, "timestamp"))
                                    if (!$util.isInteger(message.timestamp) && !(message.timestamp && $util.isInteger(message.timestamp.low) && $util.isInteger(message.timestamp.high)))
                                        return "timestamp: integer|Long expected";
                                if (message.isGroup != null && Object.hasOwnProperty.call(message, "isGroup"))
                                    if (typeof message.isGroup !== "boolean")
                                        return "isGroup: boolean expected";
                                if (message.singleChatInfo != null && Object.hasOwnProperty.call(message, "singleChatInfo")) {
                                    let error = $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo.verify(message.singleChatInfo, long + 1);
                                    if (error)
                                        return "singleChatInfo." + error;
                                }
                                if (message.groupChatInfo != null && Object.hasOwnProperty.call(message, "groupChatInfo")) {
                                    let error = $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo.verify(message.groupChatInfo, long + 1);
                                    if (error)
                                        return "groupChatInfo." + error;
                                }
                                if (message.clientMessageId != null && Object.hasOwnProperty.call(message, "clientMessageId"))
                                    if (!$util.isString(message.clientMessageId))
                                        return "clientMessageId: string expected";
                                if (message.replyMessageId != null && Object.hasOwnProperty.call(message, "replyMessageId"))
                                    if (!$util.isString(message.replyMessageId))
                                        return "replyMessageId: string expected";
                                if (message.forwardMessageId != null && Object.hasOwnProperty.call(message, "forwardMessageId"))
                                    if (!$util.isString(message.forwardMessageId))
                                        return "forwardMessageId: string expected";
                                if (message.mentionUserIds != null && Object.hasOwnProperty.call(message, "mentionUserIds")) {
                                    if (!Array.isArray(message.mentionUserIds))
                                        return "mentionUserIds: array expected";
                                    for (let i = 0; i < message.mentionUserIds.length; ++i)
                                        if (!$util.isString(message.mentionUserIds[i]))
                                            return "mentionUserIds: string[] expected";
                                }
                                if (message.mentionAll != null && Object.hasOwnProperty.call(message, "mentionAll"))
                                    if (typeof message.mentionAll !== "boolean")
                                        return "mentionAll: boolean expected";
                                if (message.mentionSpans != null && Object.hasOwnProperty.call(message, "mentionSpans")) {
                                    if (!Array.isArray(message.mentionSpans))
                                        return "mentionSpans: array expected";
                                    for (let i = 0; i < message.mentionSpans.length; ++i) {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.MentionSpan.verify(message.mentionSpans[i], long + 1);
                                        if (error)
                                            return "mentionSpans." + error;
                                    }
                                }
                                if (message.textContent != null && Object.hasOwnProperty.call(message, "textContent")) {
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.TextContent.verify(message.textContent, long + 1);
                                        if (error)
                                            return "textContent." + error;
                                    }
                                }
                                if (message.imageContent != null && Object.hasOwnProperty.call(message, "imageContent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.ImageContent.verify(message.imageContent, long + 1);
                                        if (error)
                                            return "imageContent." + error;
                                    }
                                }
                                if (message.textAndImageContent != null && Object.hasOwnProperty.call(message, "textAndImageContent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent.verify(message.textAndImageContent, long + 1);
                                        if (error)
                                            return "textAndImageContent." + error;
                                    }
                                }
                                if (message.pongPing != null && Object.hasOwnProperty.call(message, "pongPing")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.Ping.verify(message.pongPing, long + 1);
                                        if (error)
                                            return "pongPing." + error;
                                    }
                                }
                                if (message.pongResponse != null && Object.hasOwnProperty.call(message, "pongResponse")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.Pong.verify(message.pongResponse, long + 1);
                                        if (error)
                                            return "pongResponse." + error;
                                    }
                                }
                                if (message.authMessage != null && Object.hasOwnProperty.call(message, "authMessage")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.Auth.verify(message.authMessage, long + 1);
                                        if (error)
                                            return "authMessage." + error;
                                    }
                                }
                                if (message.presenceMessage != null && Object.hasOwnProperty.call(message, "presenceMessage")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.Presence.verify(message.presenceMessage, long + 1);
                                        if (error)
                                            return "presenceMessage." + error;
                                    }
                                }
                                if (message.friendRequestEvent != null && Object.hasOwnProperty.call(message, "friendRequestEvent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent.verify(message.friendRequestEvent, long + 1);
                                        if (error)
                                            return "friendRequestEvent." + error;
                                    }
                                }
                                if (message.fileContent != null && Object.hasOwnProperty.call(message, "fileContent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.FileContent.verify(message.fileContent, long + 1);
                                        if (error)
                                            return "fileContent." + error;
                                    }
                                }
                                if (message.videoContent != null && Object.hasOwnProperty.call(message, "videoContent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.VideoContent.verify(message.videoContent, long + 1);
                                        if (error)
                                            return "videoContent." + error;
                                    }
                                }
                                if (message.audioContent != null && Object.hasOwnProperty.call(message, "audioContent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.AudioContent.verify(message.audioContent, long + 1);
                                        if (error)
                                            return "audioContent." + error;
                                    }
                                }
                                if (message.recallContent != null && Object.hasOwnProperty.call(message, "recallContent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.RecallContent.verify(message.recallContent, long + 1);
                                        if (error)
                                            return "recallContent." + error;
                                    }
                                }
                                if (message.deliveryAck != null && Object.hasOwnProperty.call(message, "deliveryAck")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.DeliveryAck.verify(message.deliveryAck, long + 1);
                                        if (error)
                                            return "deliveryAck." + error;
                                    }
                                }
                                if (message.socialEvent != null && Object.hasOwnProperty.call(message, "socialEvent")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.SocialEvent.verify(message.socialEvent, long + 1);
                                        if (error)
                                            return "socialEvent." + error;
                                    }
                                }
                                if (message.socialSubscription != null && Object.hasOwnProperty.call(message, "socialSubscription")) {
                                    if (properties.content === 1)
                                        return "content: multiple values";
                                    properties.content = 1;
                                    {
                                        let error = $root.io.github.xiaotang.novartc.server.proto.SocialSubscription.verify(message.socialSubscription, long + 1);
                                        if (error)
                                            return "socialSubscription." + error;
                                    }
                                }
                                return null;
                            };

                            MsgBody.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.MsgBody)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.MsgBody();
                                if (object.messageId != null)
                                    message.messageId = String(object.messageId);
                                switch (object.messageType) {
                                default:
                                    if (typeof object.messageType === "number") {
                                        message.messageType = object.messageType;
                                        break;
                                    }
                                    break;
                                case "TEXT":
                                case 0:
                                    message.messageType = 0;
                                    break;
                                case "IMAGE":
                                case 1:
                                    message.messageType = 1;
                                    break;
                                case "VIDEO":
                                case 2:
                                    message.messageType = 2;
                                    break;
                                case "AUDIO":
                                case 3:
                                    message.messageType = 3;
                                    break;
                                case "FILE":
                                case 4:
                                    message.messageType = 4;
                                    break;
                                case "TEXT_AND_IMAGE":
                                case 5:
                                    message.messageType = 5;
                                    break;
                                case "SYSTEM":
                                case 6:
                                    message.messageType = 6;
                                    break;
                                case "PING":
                                case 7:
                                    message.messageType = 7;
                                    break;
                                case "PONG":
                                case 8:
                                    message.messageType = 8;
                                    break;
                                case "AUTH":
                                case 9:
                                    message.messageType = 9;
                                    break;
                                case "PRESENCE":
                                case 10:
                                    message.messageType = 10;
                                    break;
                                case "FRIEND_REQUEST":
                                case 11:
                                    message.messageType = 11;
                                    break;
                                case "RECALL":
                                case 12:
                                    message.messageType = 12;
                                    break;
                                case "DELIVERY_ACK":
                                case 13:
                                    message.messageType = 13;
                                    break;
                                case "SOCIAL_EVENT":
                                case 14:
                                    message.messageType = 14;
                                    break;
                                case "SOCIAL_SUBSCRIBE":
                                case 15:
                                    message.messageType = 15;
                                    break;
                                }
                                if (object.sender != null) {
                                    if (!$util.isObject(object.sender))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.sender: object expected");
                                    message.sender = $root.io.github.xiaotang.novartc.server.proto.User.fromObject(object.sender, long + 1);
                                }
                                if (object.timestamp != null)
                                    if ($util.Long)
                                        message.timestamp = $util.Long.fromValue(object.timestamp, false);
                                    else if (typeof object.timestamp === "string")
                                        message.timestamp = parseInt(object.timestamp, 10);
                                    else if (typeof object.timestamp === "number")
                                        message.timestamp = object.timestamp;
                                    else if (typeof object.timestamp === "object")
                                        message.timestamp = new $util.LongBits(object.timestamp.low >>> 0, object.timestamp.high >>> 0).toNumber();
                                if (object.isGroup != null)
                                    message.isGroup = Boolean(object.isGroup);
                                if (object.singleChatInfo != null) {
                                    if (!$util.isObject(object.singleChatInfo))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.singleChatInfo: object expected");
                                    message.singleChatInfo = $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo.fromObject(object.singleChatInfo, long + 1);
                                }
                                if (object.groupChatInfo != null) {
                                    if (!$util.isObject(object.groupChatInfo))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.groupChatInfo: object expected");
                                    message.groupChatInfo = $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo.fromObject(object.groupChatInfo, long + 1);
                                }
                                if (object.clientMessageId != null)
                                    message.clientMessageId = String(object.clientMessageId);
                                if (object.replyMessageId != null)
                                    message.replyMessageId = String(object.replyMessageId);
                                if (object.forwardMessageId != null)
                                    message.forwardMessageId = String(object.forwardMessageId);
                                if (object.mentionUserIds) {
                                    if (!Array.isArray(object.mentionUserIds))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.mentionUserIds: array expected");
                                    message.mentionUserIds = [];
                                    for (let i = 0; i < object.mentionUserIds.length; ++i)
                                        message.mentionUserIds[i] = String(object.mentionUserIds[i]);
                                }
                                if (object.mentionAll != null)
                                    message.mentionAll = Boolean(object.mentionAll);
                                if (object.mentionSpans) {
                                    if (!Array.isArray(object.mentionSpans))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.mentionSpans: array expected");
                                    message.mentionSpans = [];
                                    for (let i = 0; i < object.mentionSpans.length; ++i) {
                                        if (!$util.isObject(object.mentionSpans[i]))
                                            throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.mentionSpans: object expected");
                                        message.mentionSpans[i] = $root.io.github.xiaotang.novartc.server.proto.MentionSpan.fromObject(object.mentionSpans[i], long + 1);
                                    }
                                }
                                if (object.textContent != null) {
                                    if (!$util.isObject(object.textContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.textContent: object expected");
                                    message.textContent = $root.io.github.xiaotang.novartc.server.proto.TextContent.fromObject(object.textContent, long + 1);
                                }
                                if (object.imageContent != null) {
                                    if (!$util.isObject(object.imageContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.imageContent: object expected");
                                    message.imageContent = $root.io.github.xiaotang.novartc.server.proto.ImageContent.fromObject(object.imageContent, long + 1);
                                }
                                if (object.textAndImageContent != null) {
                                    if (!$util.isObject(object.textAndImageContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.textAndImageContent: object expected");
                                    message.textAndImageContent = $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent.fromObject(object.textAndImageContent, long + 1);
                                }
                                if (object.pongPing != null) {
                                    if (!$util.isObject(object.pongPing))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.pongPing: object expected");
                                    message.pongPing = $root.io.github.xiaotang.novartc.server.proto.Ping.fromObject(object.pongPing, long + 1);
                                }
                                if (object.pongResponse != null) {
                                    if (!$util.isObject(object.pongResponse))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.pongResponse: object expected");
                                    message.pongResponse = $root.io.github.xiaotang.novartc.server.proto.Pong.fromObject(object.pongResponse, long + 1);
                                }
                                if (object.authMessage != null) {
                                    if (!$util.isObject(object.authMessage))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.authMessage: object expected");
                                    message.authMessage = $root.io.github.xiaotang.novartc.server.proto.Auth.fromObject(object.authMessage, long + 1);
                                }
                                if (object.presenceMessage != null) {
                                    if (!$util.isObject(object.presenceMessage))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.presenceMessage: object expected");
                                    message.presenceMessage = $root.io.github.xiaotang.novartc.server.proto.Presence.fromObject(object.presenceMessage, long + 1);
                                }
                                if (object.friendRequestEvent != null) {
                                    if (!$util.isObject(object.friendRequestEvent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.friendRequestEvent: object expected");
                                    message.friendRequestEvent = $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent.fromObject(object.friendRequestEvent, long + 1);
                                }
                                if (object.fileContent != null) {
                                    if (!$util.isObject(object.fileContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.fileContent: object expected");
                                    message.fileContent = $root.io.github.xiaotang.novartc.server.proto.FileContent.fromObject(object.fileContent, long + 1);
                                }
                                if (object.videoContent != null) {
                                    if (!$util.isObject(object.videoContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.videoContent: object expected");
                                    message.videoContent = $root.io.github.xiaotang.novartc.server.proto.VideoContent.fromObject(object.videoContent, long + 1);
                                }
                                if (object.audioContent != null) {
                                    if (!$util.isObject(object.audioContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.audioContent: object expected");
                                    message.audioContent = $root.io.github.xiaotang.novartc.server.proto.AudioContent.fromObject(object.audioContent, long + 1);
                                }
                                if (object.recallContent != null) {
                                    if (!$util.isObject(object.recallContent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.recallContent: object expected");
                                    message.recallContent = $root.io.github.xiaotang.novartc.server.proto.RecallContent.fromObject(object.recallContent, long + 1);
                                }
                                if (object.deliveryAck != null) {
                                    if (!$util.isObject(object.deliveryAck))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.deliveryAck: object expected");
                                    message.deliveryAck = $root.io.github.xiaotang.novartc.server.proto.DeliveryAck.fromObject(object.deliveryAck, long + 1);
                                }
                                if (object.socialEvent != null) {
                                    if (!$util.isObject(object.socialEvent))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.socialEvent: object expected");
                                    message.socialEvent = $root.io.github.xiaotang.novartc.server.proto.SocialEvent.fromObject(object.socialEvent, long + 1);
                                }
                                if (object.socialSubscription != null) {
                                    if (!$util.isObject(object.socialSubscription))
                                        throw TypeError(".io.github.xiaotang.novartc.server.proto.MsgBody.socialSubscription: object expected");
                                    message.socialSubscription = $root.io.github.xiaotang.novartc.server.proto.SocialSubscription.fromObject(object.socialSubscription, long + 1);
                                }
                                return message;
                            };

                            MsgBody.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.arrays || options.defaults) {
                                    object.mentionUserIds = [];
                                    object.mentionSpans = [];
                                }
                                if (options.defaults) {
                                    object.messageId = "";
                                    object.messageType = options.enums === String ? "TEXT" : 0;
                                    object.sender = null;
                                    if ($util.Long) {
                                        let long = new $util.Long(0, 0, false);
                                        object.timestamp = options.longs === String ? long.toString() : options.longs === Number ? long.toNumber() : typeof BigInt !== "undefined" && options.longs === BigInt ? long.toBigInt() : long;
                                    } else
                                        object.timestamp = options.longs === String ? "0" : typeof BigInt !== "undefined" && options.longs === BigInt ? BigInt("0") : 0;
                                    object.isGroup = false;
                                    object.singleChatInfo = null;
                                    object.groupChatInfo = null;
                                    object.clientMessageId = "";
                                    object.replyMessageId = "";
                                    object.forwardMessageId = "";
                                    object.mentionAll = false;
                                }
                                if (message.messageId != null && Object.hasOwnProperty.call(message, "messageId"))
                                    object.messageId = message.messageId;
                                if (message.messageType != null && Object.hasOwnProperty.call(message, "messageType"))
                                    object.messageType = options.enums === String ? $root.io.github.xiaotang.novartc.server.proto.MessageType[message.messageType] === undefined ? message.messageType : $root.io.github.xiaotang.novartc.server.proto.MessageType[message.messageType] : message.messageType;
                                if (message.sender != null && Object.hasOwnProperty.call(message, "sender"))
                                    object.sender = $root.io.github.xiaotang.novartc.server.proto.User.toObject(message.sender, options, q + 1);
                                if (message.timestamp != null && Object.hasOwnProperty.call(message, "timestamp"))
                                    if (typeof BigInt !== "undefined" && options.longs === BigInt)
                                        object.timestamp = typeof message.timestamp === "number" ? BigInt(message.timestamp) : $util.Long.fromBits(message.timestamp.low >>> 0, message.timestamp.high >>> 0, false).toBigInt();
                                    else if (typeof message.timestamp === "number")
                                        object.timestamp = options.longs === String ? String(message.timestamp) : message.timestamp;
                                    else
                                        object.timestamp = options.longs === String ? $util.Long.prototype.toString.call(message.timestamp) : options.longs === Number ? new $util.LongBits(message.timestamp.low >>> 0, message.timestamp.high >>> 0).toNumber() : message.timestamp;
                                if (message.isGroup != null && Object.hasOwnProperty.call(message, "isGroup"))
                                    object.isGroup = message.isGroup;
                                if (message.singleChatInfo != null && Object.hasOwnProperty.call(message, "singleChatInfo"))
                                    object.singleChatInfo = $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo.toObject(message.singleChatInfo, options, q + 1);
                                if (message.groupChatInfo != null && Object.hasOwnProperty.call(message, "groupChatInfo"))
                                    object.groupChatInfo = $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo.toObject(message.groupChatInfo, options, q + 1);
                                if (message.textContent != null && Object.hasOwnProperty.call(message, "textContent")) {
                                    object.textContent = $root.io.github.xiaotang.novartc.server.proto.TextContent.toObject(message.textContent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "textContent";
                                }
                                if (message.imageContent != null && Object.hasOwnProperty.call(message, "imageContent")) {
                                    object.imageContent = $root.io.github.xiaotang.novartc.server.proto.ImageContent.toObject(message.imageContent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "imageContent";
                                }
                                if (message.textAndImageContent != null && Object.hasOwnProperty.call(message, "textAndImageContent")) {
                                    object.textAndImageContent = $root.io.github.xiaotang.novartc.server.proto.TextAndImageContent.toObject(message.textAndImageContent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "textAndImageContent";
                                }
                                if (message.pongPing != null && Object.hasOwnProperty.call(message, "pongPing")) {
                                    object.pongPing = $root.io.github.xiaotang.novartc.server.proto.Ping.toObject(message.pongPing, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "pongPing";
                                }
                                if (message.pongResponse != null && Object.hasOwnProperty.call(message, "pongResponse")) {
                                    object.pongResponse = $root.io.github.xiaotang.novartc.server.proto.Pong.toObject(message.pongResponse, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "pongResponse";
                                }
                                if (message.authMessage != null && Object.hasOwnProperty.call(message, "authMessage")) {
                                    object.authMessage = $root.io.github.xiaotang.novartc.server.proto.Auth.toObject(message.authMessage, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "authMessage";
                                }
                                if (message.presenceMessage != null && Object.hasOwnProperty.call(message, "presenceMessage")) {
                                    object.presenceMessage = $root.io.github.xiaotang.novartc.server.proto.Presence.toObject(message.presenceMessage, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "presenceMessage";
                                }
                                if (message.friendRequestEvent != null && Object.hasOwnProperty.call(message, "friendRequestEvent")) {
                                    object.friendRequestEvent = $root.io.github.xiaotang.novartc.server.proto.FriendRequestEvent.toObject(message.friendRequestEvent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "friendRequestEvent";
                                }
                                if (message.fileContent != null && Object.hasOwnProperty.call(message, "fileContent")) {
                                    object.fileContent = $root.io.github.xiaotang.novartc.server.proto.FileContent.toObject(message.fileContent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "fileContent";
                                }
                                if (message.videoContent != null && Object.hasOwnProperty.call(message, "videoContent")) {
                                    object.videoContent = $root.io.github.xiaotang.novartc.server.proto.VideoContent.toObject(message.videoContent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "videoContent";
                                }
                                if (message.audioContent != null && Object.hasOwnProperty.call(message, "audioContent")) {
                                    object.audioContent = $root.io.github.xiaotang.novartc.server.proto.AudioContent.toObject(message.audioContent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "audioContent";
                                }
                                if (message.recallContent != null && Object.hasOwnProperty.call(message, "recallContent")) {
                                    object.recallContent = $root.io.github.xiaotang.novartc.server.proto.RecallContent.toObject(message.recallContent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "recallContent";
                                }
                                if (message.clientMessageId != null && Object.hasOwnProperty.call(message, "clientMessageId"))
                                    object.clientMessageId = message.clientMessageId;
                                if (message.replyMessageId != null && Object.hasOwnProperty.call(message, "replyMessageId"))
                                    object.replyMessageId = message.replyMessageId;
                                if (message.forwardMessageId != null && Object.hasOwnProperty.call(message, "forwardMessageId"))
                                    object.forwardMessageId = message.forwardMessageId;
                                if (message.mentionUserIds && message.mentionUserIds.length) {
                                    object.mentionUserIds = [];
                                    for (let j = 0; j < message.mentionUserIds.length; ++j)
                                        object.mentionUserIds[j] = message.mentionUserIds[j];
                                }
                                if (message.mentionAll != null && Object.hasOwnProperty.call(message, "mentionAll"))
                                    object.mentionAll = message.mentionAll;
                                if (message.mentionSpans && message.mentionSpans.length) {
                                    object.mentionSpans = [];
                                    for (let j = 0; j < message.mentionSpans.length; ++j)
                                        object.mentionSpans[j] = $root.io.github.xiaotang.novartc.server.proto.MentionSpan.toObject(message.mentionSpans[j], options, q + 1);
                                }
                                if (message.deliveryAck != null && Object.hasOwnProperty.call(message, "deliveryAck")) {
                                    object.deliveryAck = $root.io.github.xiaotang.novartc.server.proto.DeliveryAck.toObject(message.deliveryAck, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "deliveryAck";
                                }
                                if (message.socialEvent != null && Object.hasOwnProperty.call(message, "socialEvent")) {
                                    object.socialEvent = $root.io.github.xiaotang.novartc.server.proto.SocialEvent.toObject(message.socialEvent, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "socialEvent";
                                }
                                if (message.socialSubscription != null && Object.hasOwnProperty.call(message, "socialSubscription")) {
                                    object.socialSubscription = $root.io.github.xiaotang.novartc.server.proto.SocialSubscription.toObject(message.socialSubscription, options, q + 1);
                                    if (options.oneofs)
                                        object.content = "socialSubscription";
                                }
                                return object;
                            };

                            MsgBody.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            MsgBody.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.MsgBody";
                            };

                            return MsgBody;
                        })();

                        proto.GroupChatInfo = (function() {

                            function GroupChatInfo(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            GroupChatInfo.prototype.chatId = "";
                            GroupChatInfo.prototype.groupId = "";

                            GroupChatInfo.create = function create(properties) {
                                return new GroupChatInfo(properties);
                            };

                            GroupChatInfo.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    writer.uint32(10).string(message.chatId);
                                if (message.groupId != null && Object.hasOwnProperty.call(message, "groupId"))
                                    writer.uint32(18).string(message.groupId);
                                return writer;
                            };

                            GroupChatInfo.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            GroupChatInfo.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.chatId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.groupId = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            GroupChatInfo.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            GroupChatInfo.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    if (!$util.isString(message.chatId))
                                        return "chatId: string expected";
                                if (message.groupId != null && Object.hasOwnProperty.call(message, "groupId"))
                                    if (!$util.isString(message.groupId))
                                        return "groupId: string expected";
                                return null;
                            };

                            GroupChatInfo.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.GroupChatInfo: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.GroupChatInfo();
                                if (object.chatId != null)
                                    message.chatId = String(object.chatId);
                                if (object.groupId != null)
                                    message.groupId = String(object.groupId);
                                return message;
                            };

                            GroupChatInfo.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.chatId = "";
                                    object.groupId = "";
                                }
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    object.chatId = message.chatId;
                                if (message.groupId != null && Object.hasOwnProperty.call(message, "groupId"))
                                    object.groupId = message.groupId;
                                return object;
                            };

                            GroupChatInfo.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            GroupChatInfo.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.GroupChatInfo";
                            };

                            return GroupChatInfo;
                        })();

                        proto.SingleChatInfo = (function() {

                            function SingleChatInfo(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            SingleChatInfo.prototype.chatId = "";
                            SingleChatInfo.prototype.user1Id = "";
                            SingleChatInfo.prototype.user2Id = "";

                            SingleChatInfo.create = function create(properties) {
                                return new SingleChatInfo(properties);
                            };

                            SingleChatInfo.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    writer.uint32(10).string(message.chatId);
                                if (message.user1Id != null && Object.hasOwnProperty.call(message, "user1Id"))
                                    writer.uint32(18).string(message.user1Id);
                                if (message.user2Id != null && Object.hasOwnProperty.call(message, "user2Id"))
                                    writer.uint32(26).string(message.user2Id);
                                return writer;
                            };

                            SingleChatInfo.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            SingleChatInfo.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.chatId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.user1Id = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.user2Id = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            SingleChatInfo.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            SingleChatInfo.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    if (!$util.isString(message.chatId))
                                        return "chatId: string expected";
                                if (message.user1Id != null && Object.hasOwnProperty.call(message, "user1Id"))
                                    if (!$util.isString(message.user1Id))
                                        return "user1Id: string expected";
                                if (message.user2Id != null && Object.hasOwnProperty.call(message, "user2Id"))
                                    if (!$util.isString(message.user2Id))
                                        return "user2Id: string expected";
                                return null;
                            };

                            SingleChatInfo.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.SingleChatInfo: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.SingleChatInfo();
                                if (object.chatId != null)
                                    message.chatId = String(object.chatId);
                                if (object.user1Id != null)
                                    message.user1Id = String(object.user1Id);
                                if (object.user2Id != null)
                                    message.user2Id = String(object.user2Id);
                                return message;
                            };

                            SingleChatInfo.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.chatId = "";
                                    object.user1Id = "";
                                    object.user2Id = "";
                                }
                                if (message.chatId != null && Object.hasOwnProperty.call(message, "chatId"))
                                    object.chatId = message.chatId;
                                if (message.user1Id != null && Object.hasOwnProperty.call(message, "user1Id"))
                                    object.user1Id = message.user1Id;
                                if (message.user2Id != null && Object.hasOwnProperty.call(message, "user2Id"))
                                    object.user2Id = message.user2Id;
                                return object;
                            };

                            SingleChatInfo.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            SingleChatInfo.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.SingleChatInfo";
                            };

                            return SingleChatInfo;
                        })();

                        proto.Ping = (function() {

                            function Ping(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            Ping.prototype.pingId = "";
                            Ping.prototype.message = "";

                            Ping.create = function create(properties) {
                                return new Ping(properties);
                            };

                            Ping.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.pingId != null && Object.hasOwnProperty.call(message, "pingId"))
                                    writer.uint32(10).string(message.pingId);
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    writer.uint32(18).string(message.message);
                                return writer;
                            };

                            Ping.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            Ping.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.Ping();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.pingId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.message = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            Ping.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            Ping.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.pingId != null && Object.hasOwnProperty.call(message, "pingId"))
                                    if (!$util.isString(message.pingId))
                                        return "pingId: string expected";
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    if (!$util.isString(message.message))
                                        return "message: string expected";
                                return null;
                            };

                            Ping.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.Ping)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.Ping: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.Ping();
                                if (object.pingId != null)
                                    message.pingId = String(object.pingId);
                                if (object.message != null)
                                    message.message = String(object.message);
                                return message;
                            };

                            Ping.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.pingId = "";
                                    object.message = "";
                                }
                                if (message.pingId != null && Object.hasOwnProperty.call(message, "pingId"))
                                    object.pingId = message.pingId;
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    object.message = message.message;
                                return object;
                            };

                            Ping.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            Ping.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.Ping";
                            };

                            return Ping;
                        })();

                        proto.Pong = (function() {

                            function Pong(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            Pong.prototype.pingId = "";
                            Pong.prototype.message = "";

                            Pong.create = function create(properties) {
                                return new Pong(properties);
                            };

                            Pong.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.pingId != null && Object.hasOwnProperty.call(message, "pingId"))
                                    writer.uint32(10).string(message.pingId);
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    writer.uint32(18).string(message.message);
                                return writer;
                            };

                            Pong.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            Pong.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.Pong();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.pingId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.message = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            Pong.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            Pong.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.pingId != null && Object.hasOwnProperty.call(message, "pingId"))
                                    if (!$util.isString(message.pingId))
                                        return "pingId: string expected";
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    if (!$util.isString(message.message))
                                        return "message: string expected";
                                return null;
                            };

                            Pong.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.Pong)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.Pong: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.Pong();
                                if (object.pingId != null)
                                    message.pingId = String(object.pingId);
                                if (object.message != null)
                                    message.message = String(object.message);
                                return message;
                            };

                            Pong.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.pingId = "";
                                    object.message = "";
                                }
                                if (message.pingId != null && Object.hasOwnProperty.call(message, "pingId"))
                                    object.pingId = message.pingId;
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    object.message = message.message;
                                return object;
                            };

                            Pong.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            Pong.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.Pong";
                            };

                            return Pong;
                        })();

                        proto.Auth = (function() {

                            function Auth(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            Auth.prototype.userId = "";
                            Auth.prototype.token = "";
                            Auth.prototype.success = false;
                            Auth.prototype.message = "";
                            Auth.prototype.deliveryAckSupported = false;

                            Auth.create = function create(properties) {
                                return new Auth(properties);
                            };

                            Auth.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    writer.uint32(10).string(message.userId);
                                if (message.token != null && Object.hasOwnProperty.call(message, "token"))
                                    writer.uint32(18).string(message.token);
                                if (message.success != null && Object.hasOwnProperty.call(message, "success"))
                                    writer.uint32(24).bool(message.success);
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    writer.uint32(34).string(message.message);
                                if (message.deliveryAckSupported != null && Object.hasOwnProperty.call(message, "deliveryAckSupported"))
                                    writer.uint32(40).bool(message.deliveryAckSupported);
                                return writer;
                            };

                            Auth.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            Auth.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.Auth();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.userId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.token = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.success = reader.bool();
                                            break;
                                        }
                                    case 4: {
                                            message.message = reader.string();
                                            break;
                                        }
                                    case 5: {
                                            message.deliveryAckSupported = reader.bool();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            Auth.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            Auth.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    if (!$util.isString(message.userId))
                                        return "userId: string expected";
                                if (message.token != null && Object.hasOwnProperty.call(message, "token"))
                                    if (!$util.isString(message.token))
                                        return "token: string expected";
                                if (message.success != null && Object.hasOwnProperty.call(message, "success"))
                                    if (typeof message.success !== "boolean")
                                        return "success: boolean expected";
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    if (!$util.isString(message.message))
                                        return "message: string expected";
                                if (message.deliveryAckSupported != null && Object.hasOwnProperty.call(message, "deliveryAckSupported"))
                                    if (typeof message.deliveryAckSupported !== "boolean")
                                        return "deliveryAckSupported: boolean expected";
                                return null;
                            };

                            Auth.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.Auth)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.Auth: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.Auth();
                                if (object.userId != null)
                                    message.userId = String(object.userId);
                                if (object.token != null)
                                    message.token = String(object.token);
                                if (object.success != null)
                                    message.success = Boolean(object.success);
                                if (object.message != null)
                                    message.message = String(object.message);
                                if (object.deliveryAckSupported != null)
                                    message.deliveryAckSupported = Boolean(object.deliveryAckSupported);
                                return message;
                            };

                            Auth.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.userId = "";
                                    object.token = "";
                                    object.success = false;
                                    object.message = "";
                                    object.deliveryAckSupported = false;
                                }
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    object.userId = message.userId;
                                if (message.token != null && Object.hasOwnProperty.call(message, "token"))
                                    object.token = message.token;
                                if (message.success != null && Object.hasOwnProperty.call(message, "success"))
                                    object.success = message.success;
                                if (message.message != null && Object.hasOwnProperty.call(message, "message"))
                                    object.message = message.message;
                                if (message.deliveryAckSupported != null && Object.hasOwnProperty.call(message, "deliveryAckSupported"))
                                    object.deliveryAckSupported = message.deliveryAckSupported;
                                return object;
                            };

                            Auth.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            Auth.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.Auth";
                            };

                            return Auth;
                        })();

                        proto.ReadStatus = (function() {

                            function ReadStatus(properties) {
                                if (properties)
                                    for (let keys = Object.keys(properties), i = 0; i < keys.length; ++i)
                                        if (properties[keys[i]] != null && keys[i] !== "__proto__")
                                            this[keys[i]] = properties[keys[i]];
                            }

                            ReadStatus.prototype.messageId = "";
                            ReadStatus.prototype.userId = "";
                            ReadStatus.prototype.readAt = "";

                            ReadStatus.create = function create(properties) {
                                return new ReadStatus(properties);
                            };

                            ReadStatus.encode = function encode(message, writer, q) {
                                if (!writer)
                                    writer = $Writer.create();
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                if (message.messageId != null && Object.hasOwnProperty.call(message, "messageId"))
                                    writer.uint32(10).string(message.messageId);
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    writer.uint32(18).string(message.userId);
                                if (message.readAt != null && Object.hasOwnProperty.call(message, "readAt"))
                                    writer.uint32(26).string(message.readAt);
                                return writer;
                            };

                            ReadStatus.encodeDelimited = function encodeDelimited(message, writer) {
                                return this.encode(message, writer && writer.len ? writer.fork() : writer).ldelim();
                            };

                            ReadStatus.decode = function decode(reader, length, error, long) {
                                if (!(reader instanceof $Reader))
                                    reader = $Reader.create(reader);
                                if (long === undefined)
                                    long = 0;
                                if (long > $Reader.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let end = length === undefined ? reader.len : reader.pos + length, message = new $root.io.github.xiaotang.novartc.server.proto.ReadStatus();
                                while (reader.pos < end) {
                                    let tag = reader.uint32();
                                    if (tag === error)
                                        break;
                                    switch (tag >>> 3) {
                                    case 1: {
                                            message.messageId = reader.string();
                                            break;
                                        }
                                    case 2: {
                                            message.userId = reader.string();
                                            break;
                                        }
                                    case 3: {
                                            message.readAt = reader.string();
                                            break;
                                        }
                                    default:
                                        reader.skipType(tag & 7, long);
                                        break;
                                    }
                                }
                                return message;
                            };

                            ReadStatus.decodeDelimited = function decodeDelimited(reader) {
                                if (!(reader instanceof $Reader))
                                    reader = new $Reader(reader);
                                return this.decode(reader, reader.uint32());
                            };

                            ReadStatus.verify = function verify(message, long) {
                                if (typeof message !== "object" || message === null)
                                    return "object expected";
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    return "maximum nesting depth exceeded";
                                if (message.messageId != null && Object.hasOwnProperty.call(message, "messageId"))
                                    if (!$util.isString(message.messageId))
                                        return "messageId: string expected";
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    if (!$util.isString(message.userId))
                                        return "userId: string expected";
                                if (message.readAt != null && Object.hasOwnProperty.call(message, "readAt"))
                                    if (!$util.isString(message.readAt))
                                        return "readAt: string expected";
                                return null;
                            };

                            ReadStatus.fromObject = function fromObject(object, long) {
                                if (object instanceof $root.io.github.xiaotang.novartc.server.proto.ReadStatus)
                                    return object;
                                if (!$util.isObject(object))
                                    throw TypeError(".io.github.xiaotang.novartc.server.proto.ReadStatus: object expected");
                                if (long === undefined)
                                    long = 0;
                                if (long > $util.recursionLimit)
                                    throw Error("maximum nesting depth exceeded");
                                let message = new $root.io.github.xiaotang.novartc.server.proto.ReadStatus();
                                if (object.messageId != null)
                                    message.messageId = String(object.messageId);
                                if (object.userId != null)
                                    message.userId = String(object.userId);
                                if (object.readAt != null)
                                    message.readAt = String(object.readAt);
                                return message;
                            };

                            ReadStatus.toObject = function toObject(message, options, q) {
                                if (!options)
                                    options = {};
                                if (q === undefined)
                                    q = 0;
                                if (q > $util.recursionLimit)
                                    throw Error("max depth exceeded");
                                let object = {};
                                if (options.defaults) {
                                    object.messageId = "";
                                    object.userId = "";
                                    object.readAt = "";
                                }
                                if (message.messageId != null && Object.hasOwnProperty.call(message, "messageId"))
                                    object.messageId = message.messageId;
                                if (message.userId != null && Object.hasOwnProperty.call(message, "userId"))
                                    object.userId = message.userId;
                                if (message.readAt != null && Object.hasOwnProperty.call(message, "readAt"))
                                    object.readAt = message.readAt;
                                return object;
                            };

                            ReadStatus.prototype.toJSON = function toJSON() {
                                return this.constructor.toObject(this, $protobuf.util.toJSONOptions);
                            };

                            ReadStatus.getTypeUrl = function getTypeUrl(typeUrlPrefix) {
                                if (typeUrlPrefix === undefined) {
                                    typeUrlPrefix = "type.googleapis.com";
                                }
                                return typeUrlPrefix + "/io.github.xiaotang.novartc.server.proto.ReadStatus";
                            };

                            return ReadStatus;
                        })();

                        return proto;
                    })();

                    return server;
                })();

                return novartc;
            })();

            return xiaotang;
        })();

        return github;
    })();

    return io;
})();

export { $root as default };
