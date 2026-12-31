// Copyright (C) 2026 Jacob Repp; SPDX-License-Identifier: GPL-3.0-or-later
package net.minecraftforge.fml.common.eventhandler;

import java.lang.annotation.*;
import java.util.Objects;

public class Event {
    @Inherited
    @Retention(RetentionPolicy.RUNTIME)
    @Target(ElementType.TYPE)
    public @interface HasResult {}

    public enum Result { DENY, DEFAULT, ALLOW }
    private boolean canceled;
    private Result result = Result.DEFAULT;

    public boolean isCancelable() { return getClass().isAnnotationPresent(Cancelable.class); }
    public boolean isCanceled() { return canceled; }
    public void setCanceled(boolean value) {
        if (!isCancelable()) throw new IllegalArgumentException("Event does not support cancellation");
        canceled = value;
    }
    public boolean hasResult() { return getClass().isAnnotationPresent(HasResult.class); }
    public Result getResult() { return result; }
    public void setResult(Result value) {
        if (!hasResult()) throw new IllegalArgumentException("Event does not support results");
        result = Objects.requireNonNull(value);
    }
}
